"use strict";

const crypto = require("node:crypto");
const ACCESS_COOKIE = "__Host-ethio_access";
const REFRESH_COOKIE = "__Host-ethio_refresh";
const CSRF_COOKIE = "__Host-ethio_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function parseCookies(header) {
  const out = Object.create(null);
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const key = part.slice(0, index).trim();
    try { out[key] = decodeURIComponent(part.slice(index + 1).trim()); } catch {}
  }
  return out;
}
function allowedOrigins(env) {
  return String(env?.CORS_ORIGINS || "https://ethio-one.onrender.com")
    .split(",").map((value) => value.trim()).filter(Boolean);
}
function isCookieBrowser(req) {
  const env = req.app?.locals?.authEnv || process.env;
  const origin = req.get("origin");
  const studioCookieMode = env.STUDIO_COOKIE_MODE === "true" && req.get("x-studio-auth") === "true";
  return (env.AUTH_COOKIE_MODE === "true" || studioCookieMode) && !!origin && allowedOrigins(env).includes(origin);
}
function accessTokenFromRequest(req) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
  if (match) return match[1].trim();
  return isCookieBrowser(req) ? (parseCookies(req.get("cookie"))[ACCESS_COOKIE] || null) : null;
}
function refreshTokenFromRequest(req) {
  return req.body?.refreshToken || parseCookies(req.get("cookie"))[REFRESH_COOKIE] || null;
}
function issueBrowserSession(req, res, session) {
  if (!isCookieBrowser(req)) return session;
  const csrfToken = crypto.randomBytes(32).toString("base64url");
  const base = "Path=/; Secure; SameSite=Lax";
  res.append("Set-Cookie", ACCESS_COOKIE + "=" + encodeURIComponent(session.accessToken) + "; " + base + "; HttpOnly; Max-Age=" + Number(session.expiresIn || 900));
  res.append("Set-Cookie", REFRESH_COOKIE + "=" + encodeURIComponent(session.refreshToken) + "; " + base + "; HttpOnly; Max-Age=2592000");
  res.append("Set-Cookie", CSRF_COOKIE + "=" + encodeURIComponent(csrfToken) + "; " + base + "; Max-Age=2592000");
  const { accessToken, refreshToken, ...safe } = session;
  return { ...safe, csrfToken, authTransport: "cookie" };
}
function issueCsrfCookie(req, res) {
  if (!isCookieBrowser(req)) return null;
  const token = crypto.randomBytes(32).toString("base64url");
  res.append("Set-Cookie", CSRF_COOKIE + "=" + encodeURIComponent(token) + "; Path=/; Secure; SameSite=Lax; Max-Age=2592000");
  return token;
}
function clearBrowserSession(res) {
  const base = "Path=/; Secure; SameSite=Lax; Max-Age=0";
  res.append("Set-Cookie", ACCESS_COOKIE + "=; " + base + "; HttpOnly");
  res.append("Set-Cookie", REFRESH_COOKIE + "=; " + base + "; HttpOnly");
  res.append("Set-Cookie", CSRF_COOKIE + "=; " + base);
}
function csrfValid(req) {
  if (!isCookieBrowser(req) || SAFE_METHODS.has(req.method)) return true;
  const cookies = parseCookies(req.get("cookie"));
  const cookie = cookies[CSRF_COOKIE] || "";
  const header = req.get("x-csrf-token") || "";
  if (!cookie || !header) return false;
  const a = Buffer.from(cookie), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function requireCsrf(req, res, next) {
  if (!csrfValid(req)) return res.status(403).json({ error: "Security check failed. Refresh the page and try again." });
  next();
}

async function hasActiveSession(db, payload, req) {
  if (!db || !payload || !/^[0-9a-f-]{36}$/i.test(String(payload.sub || "")) ||
      !/^[0-9a-f-]{36}$/i.test(String(payload.sid || ""))) return false;
  if (req && !csrfValid(req)) return false;
  const result = await db.query(
    "SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id " +
    "WHERE s.id=$1 AND s.user_id=$2 AND s.revoked_at IS NULL " +
    "AND s.expires_at>NOW() AND u.status='active' LIMIT 1",
    [payload.sid, payload.sub]
  );
  return result.rows.length > 0;
}

module.exports = {
  hasActiveSession, parseCookies, accessTokenFromRequest, refreshTokenFromRequest,
  isCookieBrowser, issueBrowserSession, issueCsrfCookie, clearBrowserSession, requireCsrf, csrfValid
};
