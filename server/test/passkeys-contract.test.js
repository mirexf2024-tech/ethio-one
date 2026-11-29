"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const routes = fs.readFileSync(path.join(root, "auth/passkeys.js"), "utf8");
const migration = fs.readFileSync(path.join(root, "schema/025_ethio_id_passkeys.sql"), "utf8");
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
