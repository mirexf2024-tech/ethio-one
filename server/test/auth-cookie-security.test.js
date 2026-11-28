"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  accessTokenFromRequest, refreshTokenFromRequest, issueBrowserSession,
  issueCsrfCookie, requireCsrf, hasActiveSession, parseCookies
} = require("../auth/session");

function makeRequest({ origin = "https://ethio-one.onrender.com", method = "GET", cookie = "", csrf = "" } = {}) {
  return {
    method,
    headers: { cookie, origin, "x-csrf-token": csrf },
    get(name) { return this.headers[String(name).toLowerCase()]; },
    app: { locals: { authEnv: {
      AUTH_COOKIE_MODE: "true",
      CORS_ORIGINS: "https://ethio-one.onrender.com"
    } } }
  };
}
function makeResponse() {
  const headers = [];
  return {
    headers,
    append(name, value) { headers.push([name, value]); },
    statusCode: 200,
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; }
  };
}
function cookieValue(headers, name) {
  const line = headers.filter(([key]) => key.toLowerCase() === "set-cookie")
    .map(([, value]) => value).find(value => value.startsWith(name + "="));
  return line ? decodeURIComponent(line.slice(name.length + 1).split(";")[0]) : null;
}

test("browser session cookies are host-only, Secure, HttpOnly and omit credentials from JSON", () => {
  const req = makeRequest();
  const res = makeResponse();
  const session = { accessToken: "access-secret", refreshToken: "refresh-secret", tokenType: "Bearer", expiresIn: 900 };
  const body = issueBrowserSession(req, res, session);
  assert.equal(body.authTransport, "cookie");
  assert.equal(body.accessToken, undefined);
  assert.equal(body.refreshToken, undefined);
  assert.equal(cookieValue(res.headers, "__Host-ethio_access"), "access-secret");
  assert.equal(cookieValue(res.headers, "__Host-ethio_refresh"), "refresh-secret");
  assert.ok(res.headers.every(([, value]) => value.includes("Secure") && value.includes("SameSite=Lax") && value.includes("Path=/")));
  assert.ok(res.headers.find(([, value]) => value.startsWith("__Host-ethio_access="))[1].includes("HttpOnly"));
  assert.ok(res.headers.find(([, value]) => value.startsWith("__Host-ethio_refresh="))[1].includes("HttpOnly"));
});

test("cookie auth is restricted to configured origins and refresh token is never exposed to JavaScript", () => {
  const access = "signed-access-token";
  const refresh = "opaque-refresh-token";
  const req = makeRequest({ cookie: "__Host-ethio_access=" + access + "; __Host-ethio_refresh=" + refresh });
  assert.equal(accessTokenFromRequest(req), access);
  assert.equal(refreshTokenFromRequest(req), refresh);
  const untrusted = makeRequest({ origin: "https://evil.example", cookie: "__Host-ethio_access=" + access });
  assert.equal(accessTokenFromRequest(untrusted), null);
});

test("browser CSRF token is issued and required for unsafe requests", async () => {
  const req = makeRequest();
  const res = makeResponse();
  const token = issueCsrfCookie(req, res);
  assert.equal(typeof token, "string");
  assert.equal(cookieValue(res.headers, "__Host-ethio_csrf"), token);

  let called = false;
  const blocked = makeRequest({ method: "POST", cookie: "__Host-ethio_csrf=" + token });
  requireCsrf(blocked, makeResponse(), () => { called = true; });
  assert.equal(called, false);

  const allowed = makeRequest({
    method: "POST",
    cookie: "__Host-ethio_csrf=" + token,
    csrf: token
  });
  requireCsrf(allowed, makeResponse(), () => { called = true; });
  assert.equal(called, true);
});

test("active-session guard rejects cookie requests with invalid CSRF before database access", async () => {
  let queried = false;
  const db = { query: async () => { queried = true; return { rows: [] }; } };
  const req = makeRequest({ method: "POST", cookie: "__Host-ethio_access=token; __Host-ethio_csrf=expected", csrf: "wrong" });
  const payload = {
    sub: "11111111-1111-4111-8111-111111111111",
    sid: "22222222-2222-4222-8222-222222222222"
  };
  assert.equal(await hasActiveSession(db, payload, req), false);
  assert.equal(queried, false);
});

test("cookie parsing tolerates malformed entries without throwing", () => {
  assert.equal(parseCookies("bad; a=one; b=%E0%A4%A").a, "one");
});
