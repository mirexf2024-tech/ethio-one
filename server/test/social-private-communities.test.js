"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const router = require("../social/routes");

const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000004";
const communityId = "00000000-0000-4000-8000-000000000002";
const secret = "private-community-test-secret";

function authorization() {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: userId,
    sid: sessionId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300
  });
  const signature = crypto.createHmac("sha256", secret).update(header + "." + payload).digest("base64url");
  return "Bearer " + header + "." + payload + "." + signature;
}

async function withServer(db) {
  const app = express();
  app.locals.authEnv = { ACCESS_TOKEN_SECRET: secret };
  app.locals.db = db;
  app.use(express.json());
  app.use("/social", router);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  return {
    request: (path, options = {}) => fetch("http://127.0.0.1:" + server.address().port + "/social" + path, {
      ...options,
      headers: { authorization: authorization(), "content-type": "application/json", ...(options.headers || {}) }
    }),
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  };
}

function authQuery(sql) {
  if (sql.includes("FROM auth_sessions s JOIN users u")) return { rows: [{ id: sessionId }] };
  if (sql.includes("FROM users WHERE id=$1 AND status='active'")) return { rows: [{ id: userId }] };
  return null;
}

test("private community join requires a valid invite code and remains idempotent for members", async () => {
  const inviteCode = "valid-private-community-invite";
  const inviteHash = crypto.createHash("sha256").update(inviteCode).digest("hex");
  let isMember = false;
  let inserts = 0;
  const db = {
    query: async (sql) => authQuery(sql) || (() => { throw new Error("Unexpected pool query: " + sql); })(),
    connect: async () => ({
      query: async (sql) => {
        if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rowCount: 0, rows: [] };
        if (sql.includes("SELECT g.id,g.visibility,g.invite_code_hash")) {
          return { rowCount: 1, rows: [{ id: communityId, visibility: "private", invite_code_hash: inviteHash, is_member: isMember }] };
        }
        if (sql.includes("INSERT INTO social_group_members(group_id,user_id,role)")) {
          if (isMember) return { rowCount: 0, rows: [] };
          inserts += 1;
          isMember = true;
          return { rowCount: 1, rows: [{ user_id: userId }] };
        }
        throw new Error("Unexpected transaction query: " + sql);
      },
      release: () => {}
    })
  };
  const fixture = await withServer(db);
  try {
    const denied = await fixture.request("/communities/" + communityId + "/join", { method: "POST", body: "{}" });
    assert.equal(denied.status, 403);
    assert.equal(inserts, 0);

    const joined = await fixture.request("/communities/" + communityId + "/join", {
      method: "POST",
      body: JSON.stringify({ inviteCode })
    });
    assert.equal(joined.status, 201);
    assert.equal((await joined.json()).joined, true);
    assert.equal(inserts, 1);

    const alreadyMember = await fixture.request("/communities/" + communityId + "/join", {
      method: "POST",
      body: JSON.stringify({ inviteCode: "wrong-code" })
    });
    assert.equal(alreadyMember.status, 200);
    assert.equal((await alreadyMember.json()).joined, false);
    assert.equal(inserts, 1);
  } finally {
    await fixture.close();
  }
});

test("community discovery only returns public communities", async () => {
  let capturedSql = "";
  const db = {
    query: async (sql) => {
      const auth = authQuery(sql);
      if (auth) return auth;
      capturedSql = sql;
      return { rows: [{ id: communityId, name: "Public Readers", visibility: "public", is_member: false }] };
    }
  };
  const fixture = await withServer(db);
  try {
    const response = await fixture.request("/communities/discover");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.communities[0].visibility, "public");
    assert.match(capturedSql, /g\.visibility='public'/);
  } finally {
    await fixture.close();
  }
});

test("private community creation returns a one-time invite code and stores only its hash", async () => {
  let insertValues;
  const db = {
    query: async (sql) => authQuery(sql) || { rows: [] },
    connect: async () => ({
      query: async (sql, values = []) => {
        if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
        if (sql.includes("INSERT INTO social_groups")) {
          insertValues = values;
          return { rows: [{
            id: communityId,
            name: "Private Readers",
            description: "Invite only",
            visibility: "private",
            created_at: "2026-12-01T12:00:00.000Z"
          }] };
        }
        if (sql.includes("INSERT INTO social_group_members")) return { rows: [{ user_id: userId }] };
        throw new Error("Unexpected transaction query: " + sql);
      },
      release: () => {}
    })
  };
  const fixture = await withServer(db);
  try {
    const response = await fixture.request("/communities", {
      method: "POST",
      body: JSON.stringify({ name: "Private Readers", description: "Invite only", visibility: "private" })
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.community.visibility, "private");
    assert.equal(typeof body.inviteCode, "string");
    assert.equal(body.inviteCode.length >= 20, true);
    assert.equal(insertValues[3], "private");
    assert.equal(insertValues[4], crypto.createHash("sha256").update(body.inviteCode).digest("hex"));
    assert.equal(insertValues.includes(body.inviteCode), false);
  } finally {
    await fixture.close();
  }
});

test("private community admin can rotate an invite code without exposing the stored hash", async () => {
  let capturedValues;
  const db = {
    query: async (sql, values = []) => {
      const auth = authQuery(sql);
      if (auth) return auth;
      if (sql.includes("UPDATE social_groups g SET invite_code_hash")) {
        capturedValues = values;
        return { rowCount: 1, rows: [{ id: communityId }] };
      }
      throw new Error("Unexpected query: " + sql);
    }
  };
  const fixture = await withServer(db);
  try {
    const response = await fixture.request("/communities/" + communityId + "/invite", { method: "POST", body: "{}" });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(typeof body.inviteCode, "string");
    assert.equal(capturedValues[2], crypto.createHash("sha256").update(body.inviteCode).digest("hex"));
    assert.equal(JSON.stringify(body).includes(capturedValues[2]), false);
  } finally {
    await fixture.close();
  }
});

test("admin can switch a community to private and receives the newly rotated invite code", async () => {
  let capturedSql = "";
  let capturedValues = [];
  const db = {
    query: async (sql) => authQuery(sql) || (() => { throw new Error("Unexpected pool query: " + sql); })(),
    connect: async () => ({
      query: async (sql, values = []) => {
        if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rowCount: 0, rows: [] };
        if (sql.includes("SELECT g.visibility FROM social_groups g WHERE g.id=$1")) return { rowCount: 1, rows: [{ visibility: "public" }] };
        if (sql.includes("UPDATE social_groups g SET name=$3,description=$4")) {
          capturedSql = sql;
          capturedValues = values;
          return { rowCount: 1, rows: [{ id: communityId, visibility: "private" }] };
        }
        throw new Error("Unexpected transaction query: " + sql);
      },
      release: () => {}
    })
  };
  const fixture = await withServer(db);
  try {
    const response = await fixture.request("/communities/" + communityId, {
      method: "PATCH",
      body: JSON.stringify({ name: "Private Readers", description: "Invite only", visibility: "private" })
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.community.visibility, "private");
    assert.equal(typeof body.inviteCode, "string");
    assert.equal(capturedValues[4], "private");
    assert.equal(capturedValues[5], crypto.createHash("sha256").update(body.inviteCode).digest("hex"));
    assert.ok(capturedSql.includes("invite_code_hash=CASE WHEN $5='public' THEN NULL WHEN $5='private' AND g.visibility<>'private' THEN $6 ELSE g.invite_code_hash END"));
  } finally {
    await fixture.close();
  }
});

test("private community detail response never exposes invite hashes", async () => {
  const db = {
    query: async (sql) => {
      const auth = authQuery(sql);
      if (auth) return auth;
      if (sql.includes("SELECT g.id,g.name,g.description,g.avatar_url,g.created_by,g.visibility")) {
        return { rowCount: 1, rows: [{
          id: communityId,
          name: "Private Readers",
          visibility: "private",
          role: "admin",
          member_count: 1
        }] };
      }
      if (sql.includes("FROM social_group_members m JOIN users u")) return { rows: [{ id: userId, username: "owner", role: "admin" }] };
      throw new Error("Unexpected query: " + sql);
    }
  };
  const fixture = await withServer(db);
  try {
    const response = await fixture.request("/communities/" + communityId);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.community.visibility, "private");
    assert.equal(body.community.invite_code_hash, undefined);
  } finally {
    await fixture.close();
  }
});
