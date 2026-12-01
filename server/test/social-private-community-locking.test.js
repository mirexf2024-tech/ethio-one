const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const socialRouter = require("../social/routes");

const userId = "00000000-0000-4000-8000-000000000001";
const communityId = "00000000-0000-4000-8000-000000000002";
const sessionId = "00000000-0000-4000-8000-000000000004";
const secret = "private-community-lock-test-secret";

function token() {
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ sub: userId, sid: sessionId, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 });
  const signature = crypto.createHmac("sha256", secret).update(header + "." + payload).digest("base64url");
  return "Bearer " + header + "." + payload + "." + signature;
}

async function withServer(t, clientQuery) {
  const app = express();
  app.locals.authEnv = { ACCESS_TOKEN_SECRET: secret };
  app.locals.db = {
    query: async sql => {
      if (sql.includes("FROM auth_sessions s JOIN users u")) return { rows: [{ id: sessionId }] };
      if (sql.includes("FROM users WHERE id=$1 AND status='active'")) return { rows: [{ id: userId }] };
      throw new Error("Unexpected pool query: " + sql);
    },
    connect: async () => ({
      query: clientQuery,
      release() {}
    })
  };
  app.use(express.json());
  app.use("/api/v1/social", socialRouter);
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  return { base: `http://127.0.0.1:${server.address().port}/api/v1/social`, authorization: token() };
}

test("private community joins lock the group row and validate invitations inside a transaction", async t => {
  const calls = [];
  const inviteCode = "valid-invite-code";
  const inviteHash = crypto.createHash("sha256").update(inviteCode).digest("hex");
  const clientQuery = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rowCount: 0, rows: [] };
    if (sql.includes("SELECT g.id,g.visibility,g.invite_code_hash") && sql.includes("FOR UPDATE OF g")) {
      return { rowCount: 1, rows: [{ id: communityId, visibility: "private", invite_code_hash: inviteHash, is_member: false }] };
    }
    if (sql.includes("INSERT INTO social_group_members")) return { rowCount: 1, rows: [{ user_id: userId }] };
    throw new Error("Unexpected transaction query: " + sql);
  };
  const { base, authorization } = await withServer(t, clientQuery);
  const response = await fetch(base + `/communities/${communityId}/join`, {
    method: "POST",
    headers: { authorization, "content-type": "application/json" },
    body: JSON.stringify({ inviteCode })
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, joined: true });
  const lockIndex = calls.findIndex(call => call.sql.includes("FOR UPDATE OF g"));
  const insertIndex = calls.findIndex(call => call.sql.includes("INSERT INTO social_group_members"));
  assert.ok(calls.findIndex(call => call.sql === "BEGIN") < lockIndex);
  assert.ok(lockIndex < insertIndex);
  assert.ok(insertIndex < calls.findIndex(call => call.sql === "COMMIT"));
});

test("private community edits lock the row before creating the invite hash", async t => {
  const calls = [];
  const clientQuery = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rowCount: 0, rows: [] };
    if (sql.includes("SELECT g.visibility") && sql.includes("FOR UPDATE OF g")) {
      return { rowCount: 1, rows: [{ visibility: "public" }] };
    }
    if (sql.includes("UPDATE social_groups g SET name=$3")) {
      return { rowCount: 1, rows: [{ id: communityId, name: "Private space", description: "", visibility: "private" }] };
    }
    throw new Error("Unexpected transaction query: " + sql);
  };
  const { base, authorization } = await withServer(t, clientQuery);
  const response = await fetch(base + `/communities/${communityId}`, {
    method: "PATCH",
    headers: { authorization, "content-type": "application/json" },
    body: JSON.stringify({ name: "Private space", description: "", visibility: "private" })
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.community.visibility, "private");
  assert.equal(typeof body.inviteCode, "string");
  assert.equal(body.inviteCode.length, 24);
  const update = calls.find(call => call.sql.includes("UPDATE social_groups g SET name=$3"));
  assert.ok(update);
  assert.equal(update.params[5], crypto.createHash("sha256").update(body.inviteCode).digest("hex"));
  const lockIndex = calls.findIndex(call => call.sql.includes("FOR UPDATE OF g"));
  const updateIndex = calls.findIndex(call => call.sql.includes("UPDATE social_groups g SET name=$3"));
  assert.ok(calls.findIndex(call => call.sql === "BEGIN") < lockIndex);
  assert.ok(lockIndex < updateIndex);
  assert.ok(updateIndex < calls.findIndex(call => call.sql === "COMMIT"));
});
