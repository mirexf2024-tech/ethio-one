"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const auth = fs.readFileSync(path.join(root, "server", "auth", "routes.js"), "utf8");
const studio = fs.readFileSync(path.join(root, "studio.html"), "utf8");
const env = fs.readFileSync(path.join(root, ".env.example"), "utf8");
const admin = fs.readFileSync(path.join(root, "server", "admin", "routes.js"), "utf8");

test("Studio is locked by default and reveals its workspace only after server authorization", () => {
  assert.match(studio, /body\.studio-locked>:not\(#studioGate\)/);
  assert.match(studio, /id="studioGate"/);
  assert.match(studio, /id="studioLoginForm"/);
  assert.match(studio, /api\/v1\/admin\/studio-github\/status/);
  assert.match(studio, /studio-authorized/);
  assert.match(admin, /router\.use\(requireSuperAdmin\)/);
});

test("Studio offers ETHIO ID and a GitHub OAuth route", () => {
  assert.match(studio, /Login with ETHIO ID/);
  assert.match(studio, /Continue with GitHub/);
  assert.match(auth, /router\.get\("\/github\/start"/);
  assert.match(auth, /router\.get\("\/github\/callback"/);
});

test("GitHub OAuth is bound to the verified Super Admin email and active role", () => {
  assert.match(auth, /item\.verified === true/);
  assert.match(auth, /r\.role_key='super_admin'/);
  assert.match(auth, /lower\(u\.email\)=lower\(\$2\)/);
  assert.match(auth, /timingSafeEqual\(saved, supplied\)/);
  assert.match(auth, /STUDIO_COOKIE_MODE !== "true"/);
});

test("OAuth credentials are server-side environment variables only", () => {
  for (const key of ["GITHUB_OAUTH_CLIENT_ID=", "GITHUB_OAUTH_CLIENT_SECRET=", "GITHUB_OAUTH_REDIRECT_URI="]) assert.ok(env.includes(key));
  assert.ok(!studio.includes("GITHUB_OAUTH_CLIENT_SECRET"));
  assert.ok(!studio.includes("GITHUB_STUDIO_TOKEN="));
});

test("Studio cookie transport is isolated from the global browser auth mode", () => {
  const { isCookieBrowser } = require("../auth/session");
  const makeRequest = (origin, studioHeader, globalMode = "false") => ({
    app: { locals: { authEnv: { AUTH_COOKIE_MODE: globalMode, STUDIO_COOKIE_MODE: "true", CORS_ORIGINS: "https://ethio-one.onrender.com" } } },
    get(name) { return ({ origin, "x-studio-auth": studioHeader })[name.toLowerCase()]; }
  });
  assert.equal(isCookieBrowser(makeRequest("https://ethio-one.onrender.com", "true")), true);
  assert.equal(isCookieBrowser(makeRequest("https://ethio-one.onrender.com", "")), false);
  assert.equal(isCookieBrowser(makeRequest("https://attacker.example", "true")), false);
  assert.equal(isCookieBrowser(makeRequest("https://ethio-one.onrender.com", "", "true")), true);
});
