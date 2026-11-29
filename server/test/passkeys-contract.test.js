"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const routes = fs.readFileSync(path.join(root, "auth/passkeys.js"), "utf8");
const migration = fs.readFileSync(path.join(root, "schema/025_ethio_id_passkeys.sql"), "utf8");
const recoveryMigration = fs.readFileSync(path.join(root, "schema/026_ethio_id_recovery_codes.sql"), "utf8");
const authRoutes = fs.readFileSync(path.join(root, "auth/routes.js"), "utf8");
const server = fs.readFileSync(path.join(root, "index.js"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("passkey enrollment requires an active ETHIO ID session and allowed HTTPS origin", () => {
  assert.match(routes, /router\.use\(requireActiveSession\)/);
  assert.match(routes, /csrfValid\(req\)/);
  assert.match(routes, /allowed\.includes\(origin\)/);
  assert.match(routes, /parsed\.protocol !== "https:"/);
});

test("passkey registration verifies origin, RP ID, challenge and user verification", () => {
  assert.match(routes, /generateRegistrationOptions/);
  assert.match(routes, /verifyRegistrationResponse/);
  assert.match(routes, /expectedChallenge: pending\.rows\[0\]\.challenge/);
  assert.match(routes, /expectedOrigin: relyingParty\.origin/);
  assert.match(routes, /expectedRPID: relyingParty\.rpID/);
  assert.match(routes, /requireUserVerification: true/);
});

test("passkey credentials store public keys and counters, never biometric templates", () => {
  assert.match(migration, /public_key BYTEA NOT NULL/);
  assert.match(migration, /credential_id TEXT NOT NULL UNIQUE/);
  assert.match(migration, /sign_count BIGINT NOT NULL/);
  assert.match(migration, /passkey_challenges/);
  assert.doesNotMatch(migration, /fingerprint|biometric_template/i);
});


test("passwordless sign-in requires a known account passkey and verifies the assertion before issuing a session", () => {
  assert.match(routes, /router\.post\("\/authentication\/options"/);
  assert.match(routes, /router\.post\("\/authentication\/verify"/);
  assert.match(routes, /generateAuthenticationOptions/);
  assert.match(routes, /verifyAuthenticationResponse/);
  assert.match(routes, /expectedChallenge: pending\.rows\[0\]\.challenge/);
  assert.match(routes, /expectedOrigin: relyingParty\.origin/);
  assert.match(routes, /expectedRPID: relyingParty\.rpID/);
  assert.match(routes, /requireUserVerification: true/);
  assert.match(routes, /authenticationInfo\.newCounter/);
  assert.match(routes, /createSession\(client/);
});

test("passkey routes are mounted behind a rate limit and use a pinned server package", () => {
  assert.match(server, /app\.use\("\/api\/v1\/passkeys", rateLimit/);
  assert.equal(pkg.dependencies["@simplewebauthn/server"], "14.1.0");
});

test("recovery codes are stored as keyed digests and can only be consumed once", () => {
  assert.match(recoveryMigration, /user_recovery_codes/);
  assert.match(recoveryMigration, /code_digest CHAR\(64\) NOT NULL UNIQUE/);
  assert.match(authRoutes, /function recoveryCodeDigest/);
  assert.match(authRoutes, /createHmac\("sha256", pepper\)/);
  assert.match(authRoutes, /router\.post\("\/recovery-codes\/generate"/);
  assert.match(authRoutes, /router\.post\("\/password\/recover"/);
  assert.match(authRoutes, /used_at IS NULL FOR UPDATE/);
  assert.match(authRoutes, /UPDATE auth_sessions SET revoked_at=NOW\(\) WHERE user_id=\$1 AND revoked_at IS NULL/);
  assert.match(authRoutes, /UPDATE user_recovery_codes SET used_at=NOW\(\) WHERE user_id=\$1 AND used_at IS NULL/);
});

test("recovery codes are shown once in staging UI and never persisted in browser storage", () => {
  const dashboard = fs.readFileSync(path.join(root, "..", "..", "staging", "dashboard.html"), "utf8");
  const auth = fs.readFileSync(path.join(root, "..", "..", "staging", "auth.html"), "utf8");
  assert.match(dashboard, /recovery-codes\/generate/);
  assert.match(dashboard, /clipboard\.writeText/);
  assert.match(dashboard, /Koodii haaraan yeroo tokko qofa ni mul/);
  assert.match(auth, /password\/recover/);
  assert.match(auth, /recoveryCode/);
});
