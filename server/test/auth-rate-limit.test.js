"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { consumeAuthAttempt } = require("../auth/rateLimit");

test("authentication attempt limiter stores only an HMAC scope digest", async () => {
  let captured;
  const db = {
    async query(sql, params) {
      captured = { sql, params };
      return { rows: [{ attempt_count: 3, window_started_at: new Date(Date.now() - 1000) }] };
    }
  };
  const result = await consumeAuthAttempt(db, { AUTH_CHALLENGE_PEPPER: "test-pepper-value-that-is-long-enough-123456" }, {
    action: "login",
    identity: "private-contact-identifier",
    ip: "203.0.113.10",
    limit: 2,
    windowSeconds: 900
  });

  assert.equal(result.allowed, false);
  assert.ok(result.retryAfterSeconds > 0);
  assert.match(captured.params[1], /^[a-f0-9]{64}$/);
  assert.equal(captured.params.includes("private-contact-identifier"), false);
  assert.equal(captured.params.includes("203.0.113.10"), false);
  assert.match(captured.sql, /ON CONFLICT \(action, scope_digest\) DO UPDATE/);
});

test("authentication attempt limiter fails closed without its HMAC secret", async () => {
  await assert.rejects(
    consumeAuthAttempt({ query: async () => ({ rows: [] }) }, {}, {
      action: "login", identity: "identifier", ip: "ip", limit: 2, windowSeconds: 900
    }),
    /not configured/
  );
});
