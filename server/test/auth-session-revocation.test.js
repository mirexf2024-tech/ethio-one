"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const crypto = require("node:crypto");
const authRouter = require("../auth/routes");
const security = require("../auth/security");

test("logout immediately revokes the access token tied to that database session", async (t) => {
  const userId = "11111111-1111-4111-8111-111111111111";
  const sessionId = "22222222-2222-4222-8222-222222222222";
  const secret = "access-token-test-secret-value-at-least-32-chars";
  const pepper = "auth-challenge-test-pepper-value-at-least-32";
  const passwordHash = await security.hashPassword("correct horse battery staple");
  let revoked = false;
  let storedRefreshDigest = null;

  const user = {
    id: userId, ethio_id: "E1-TEST0000001", full_name: "Test Member",
    username: "test_member", email: "member@example.test", phone: null,
    password_hash: passwordHash, account_type: "member", status: "active",
    email_verified_at: new Date(), phone_verified_at: null,
    identity_verification_status: "unverified",
    identity_verification_updated_at: null, created_at: new Date()
  };

  const db = {
    async query(sql, params = []) {
      if (sql.includes("INSERT INTO auth_rate_limits")) {
        return { rows: [{ attempt_count: 1, window_started_at: new Date() }] };
      }
      if (sql.includes("SELECT * FROM users WHERE lower(email)")) {
        return { rows: [user] };
      }
      if (sql.includes("INSERT INTO auth_sessions") && sql.includes("RETURNING id")) {
        storedRefreshDigest = params[1];
        return { rows: [{ id: sessionId }] };
      }
      if (sql.includes("SELECT s.id FROM auth_sessions s JOIN users u")) {
        return { rows: revoked ? [] : [{ id: sessionId }] };
      }
      if (sql.includes("SELECT id,ethio_id,full_name,username,email,phone,account_type,status")) {
        return { rows: [user] };
      }
      if (sql.includes("UPDATE auth_sessions SET revoked_at=NOW() WHERE refresh_token_digest")) {
        assert.equal(params[0], storedRefreshDigest);
        revoked = true;
        return { rows: [], rowCount: 1 };
      }
      throw new Error("Unexpected SQL in auth session test: " + sql);
    }
  };

  const app = express();
  app.use(express.json());
  app.locals.db = db;
  app.locals.authEnv = {
    AUTH_ENABLED: "true",
    AUTH_CHALLENGE_PEPPER: pepper,
    ACCESS_TOKEN_SECRET: secret
  };
  app.use("/api/v1/auth", authRouter);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/auth";

  const loginResponse = await fetch(base + "/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identity: user.email, password: "correct horse battery staple" })
  });
  assert.equal(loginResponse.status, 200);
  const session = await loginResponse.json();
  assert.ok(session.accessToken);
  assert.ok(session.refreshToken);
  const payload = JSON.parse(Buffer.from(session.accessToken.split(".")[1], "base64url").toString("utf8"));
  assert.equal(payload.sid, sessionId);

  const beforeLogout = await fetch(base + "/me", {
    headers: { Authorization: "Bearer " + session.accessToken }
  });
  assert.equal(beforeLogout.status, 200);

  const logoutResponse = await fetch(base + "/logout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: session.refreshToken })
  });
  assert.equal(logoutResponse.status, 200);
  assert.equal(revoked, true);

  const afterLogout = await fetch(base + "/me", {
    headers: { Authorization: "Bearer " + session.accessToken }
  });
  assert.equal(afterLogout.status, 401);
});
