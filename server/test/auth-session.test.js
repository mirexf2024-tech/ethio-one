"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { hasActiveSession } = require("../auth/session");

test("active session validation requires matching user and session UUID claims", async () => {
  let captured;
  const db = { query: async (sql, params) => {
    captured = { sql, params };
    return { rows: [{ id: params[0] }] };
  }};
  const payload = {
    sub: "11111111-1111-4111-8111-111111111111",
    sid: "22222222-2222-4222-8222-222222222222"
  };
  assert.equal(await hasActiveSession(db, payload), true);
  assert.match(captured.sql, /s\.id=\$1 AND s\.user_id=\$2 AND s\.revoked_at IS NULL/);
  assert.deepEqual(captured.params, [payload.sid, payload.sub]);
});

test("active session validation rejects missing, malformed, or revoked sessions", async () => {
  let queried = false;
  const db = { query: async () => { queried = true; return { rows: [] }; } };
  assert.equal(await hasActiveSession(db, { sub: "not-a-uuid", sid: "not-a-uuid" }), false);
  assert.equal(queried, false);
  assert.equal(await hasActiveSession(db, {
    sub: "11111111-1111-4111-8111-111111111111",
    sid: "22222222-2222-4222-8222-222222222222"
  }), false);
});
