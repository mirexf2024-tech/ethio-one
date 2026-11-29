"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const routes = fs.readFileSync(path.join(root, "auth/routes.js"), "utf8");
const webAuth = fs.readFileSync(path.join(root, "..", "auth.html"), "utf8");
const mobile = fs.readFileSync(path.join(root, "..", "apps/mobile/App.tsx"), "utf8");
const rateLimitMigration = fs.readFileSync(path.join(root, "schema/024_auth_rate_limits.sql"), "utf8");

test("registration accepts one contact or both, but never neither", () => {
  assert.match(routes, /const email=typeof b\.email==="string" && b\.email\.trim\(\) \? security\.normalizeEmail\(b\.email\) : null/);
  assert.match(routes, /const phone=typeof b\.phone==="string" && b\.phone\.trim\(\) \? security\.normalizePhone\(b\.phone\) : null/);
  assert.match(routes, /if \(!email && !phone\)/);
  assert.match(routes, /\(channel === "email" && !email\)/);
  assert.match(routes, /\(channel === "sms" && !phone\)/);
});

test("pending-account login returns the channel of its live verification challenge", () => {
  assert.match(routes, /SELECT channel FROM auth_challenges WHERE user_id=\$1 AND purpose='verify_contact' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1/);
  assert.doesNotMatch(routes, /status:"pending_verification",userId:user\.id,channel:"email"/);
});

test("password recovery only sends to a verified contact and uses its selected provider", () => {
  assert.match(routes, /const verifiedCol=b\.channel==="email"\?"email_verified_at":"phone_verified_at"/);
  assert.match(routes, /if \(b\.channel === "sms"\) await sendVerificationSms/);
  assert.match(routes, /else await sendVerificationEmail/);
  assert.match(routes, /!\["email","sms"\]\.includes\(b\.channel\)/);
  assert.match(routes, /u\.\"\+verifiedCol\+\" IS NOT NULL/);
});

test("web registration and recovery expose email and phone as real input choices", () => {
  assert.match(webAuth, /id="phone"[^>]*autocomplete="tel"[^>]*>/);
  assert.match(webAuth, /id="email"[^>]*autocomplete="email"[^>]*>/);
  assert.match(webAuth, /id="resetChannel"/);
  assert.match(webAuth, /channel:\$\("resetChannel"\)\.value/);
  assert.match(webAuth, /const chosenChannel=\$\("channel"\)\.value/);
});

test("mobile registration sends the supplied phone and email to the real auth API", () => {
  assert.match(mobile, /phone:form\.phone\.trim\(\)\|\|undefined/);
  assert.match(mobile, /email:form\.email\.trim\(\)\|\|undefined/);
  assert.match(mobile, /if\(channel==="sms"&&!form\.phone\.trim\(\)\)/);
  assert.match(mobile, /if\(channel==="email"&&!form\.email\.trim\(\)\)/);
});

test("authentication routes apply hashed per-IP and identifier limits", () => {
  assert.match(routes, /consumeAuthAttempt/);
  for (const action of ["register", "verify", "login", "resend", "password_forgot", "password_reset", "contact_start", "contact_confirm"]) {
    assert.match(routes, new RegExp('enforceAuthLimit\\(req,\\s*res,\\s*"' + action + '"'));
  }
  assert.match(rateLimitMigration, /CREATE TABLE IF NOT EXISTS auth_rate_limits/i);
  assert.match(rateLimitMigration, /scope_digest CHAR\(64\)/i);
  assert.match(rateLimitMigration, /024_auth_rate_limits/);
});


test("secondary contact verification is authenticated and uses the saved contact only", () => {
  assert.match(routes, /router\.post\("\/contacts\/verification\/start"/);
  assert.match(routes, /router\.post\("\/contacts\/verification\/confirm"/);
  assert.match(routes, /await authenticatedPayload\(req, db, env\)/);
  assert.match(routes, /SELECT id," \+ column \+ " AS destination," \+ verifiedColumn/);
  assert.match(routes, /UPDATE users SET " \+ verifiedColumn \+ "=NOW\(\)/);
  assert.doesNotMatch(routes, /contacts\/verification\/start[\s\S]{0,1800}req\.body\?\.destination/);
  assert.match(routes, /contact_verified/);
});


test("secondary contact verification security events are accepted by the audit logger", () => {
  const audit = fs.readFileSync(path.join(root, "admin/audit.js"), "utf8");
  assert.match(audit, /"contact_verified"/);
  assert.match(audit, /"purpose"/);
});


test("access tokens are bound to one active, revocable database session", () => {
  assert.match(routes, /sid: sessionId/);
  assert.match(routes, /header\.alg !== "HS256" \|\| header\.typ !== "JWT"/);
  assert.match(routes, /async function authenticatedPayload\(req, db, env\)/);
  assert.match(routes, /s\.id=\$1 AND s\.user_id=\$2 AND s\.revoked_at IS NULL AND s\.expires_at>NOW\(\) AND u\.status='active'/);
  assert.match(routes, /authenticatedPayload\(req,req\.app\.locals\.db,env\)/);
  assert.match(routes, /await authenticatedPayload\(req, db, env\)/);
});

test("new login and refresh access tokens carry the created session id", () => {
  assert.match(routes, /INSERT INTO auth_sessions \\(user_id, family_id, refresh_token_digest, expires_at(?:, [^)]+)?\\)[\\s\\S]{0,400}RETURNING id/);
  assert.match(routes, /accessToken\(user, env, created\.rows\[0\]\.id\)/);
  assert.match(routes, /INSERT INTO auth_sessions \\(user_id,family_id,refresh_token_digest,expires_at(?:,[^)]+)?\\)[\\s\\S]{0,400}RETURNING id/);
  assert.match(routes, /accessToken:\s*accessToken\(\{id:session\.user_id,username:session\.username\},env,nextSession\.rows\[0\]\.id\)/);
});


test("email and phone sign-in require the matching contact to be verified", () => {
  assert.match(routes, /lower\(email\)=lower\(\$1\) AND email_verified_at IS NOT NULL/);
  assert.match(routes, /phone=\$2 AND phone_verified_at IS NOT NULL/);
});


test("all protected service routers validate the live ETHIO ID session", () => {
  const guarded = [
    "foundation/routes.js",
    "subscriptions/routes.js",
    "admin/routes.js",
    "wallet/routes.js",
    "earn/routes.js",
    "social/routes.js",
    "telegram/routes.js",
    "lottery/routes.js",
    "payments/payo.js"
  ];
  for (const relativePath of guarded) {
    const source = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(source, /await hasActiveSession/ , relativePath + " must enforce the shared active-session guard");
  }
});


test("all protected service routers accept only the shared cookie-aware credential reader", () => {
  const guarded = [
    "foundation/routes.js",
    "subscriptions/routes.js",
    "admin/routes.js",
    "wallet/routes.js",
    "earn/routes.js",
    "social/routes.js",
    "telegram/routes.js",
    "lottery/routes.js",
    "payments/payo.js"
  ];
  for (const relativePath of guarded) {
    const source = fs.readFileSync(path.join(root, relativePath), "utf8");
    assert.match(source, /accessTokenFromRequest/ , relativePath + " must use the shared credential reader");
    assert.match(source, /hasActiveSession\([^;]+req\)/ , relativePath + " must enforce CSRF/session checks");
  }
});
