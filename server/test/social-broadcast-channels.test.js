const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const socialRouter = require("../social/routes");

const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000004";
const channelId = "00000000-0000-4000-8000-000000000009";
const secret = "broadcast-channel-test-secret";
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function authorization(forUser = userId) {
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ sub: forUser, sid: sessionId, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 300 });
  return "Bearer " + header + "." + payload + "." + crypto.createHmac("sha256", secret).update(header + "." + payload).digest("base64url");
}
async function startServer(t, db) {
  const app = express();
  app.locals.authEnv = { ACCESS_TOKEN_SECRET: secret };
  app.locals.db = db;
  app.use(express.json());
  app.use("/api/v1/social", socialRouter);
  const server = app.listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  return "http://127.0.0.1:" + server.address().port + "/api/v1/social";
}
function authQueries(sql) {
  if (sql.includes("FROM auth_sessions s JOIN users u")) return { rows: [{ id: sessionId }], rowCount: 1 };
  if (sql.includes("FROM users WHERE id=$1 AND status='active'")) return { rows: [{ id: userId }], rowCount: 1 };
  return null;
}

test("broadcast channel discovery is public and returns channel rows", async t => {
  const db = { query: async (sql, params) => {
    const auth = authQueries(sql); if (auth) return auth;
    assert.match(sql, /FROM social_broadcast_channels/);
    assert.equal(params[0], "music");
    return { rows: [{ id: channelId, name: "Music", handle: "music_updates", subscriber_count: 4, is_subscribed: false }], rowCount: 1 };
  }};
  const base = await startServer(t, db);
  const response = await fetch(base + "/channels/discover?q=music");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.channels[0].handle, "music_updates");
});

test("broadcast channel creation requires an account and validates handles", async t => {
  const db = { query: async (sql) => authQueries(sql) || { rows: [], rowCount: 0 } };
  const base = await startServer(t, db);
  const anonymous = await fetch(base + "/channels", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Music", handle: "music_updates" }) });
  assert.equal(anonymous.status, 401);
  const invalid = await fetch(base + "/channels", { method: "POST", headers: { authorization: authorization(), "content-type": "application/json" }, body: JSON.stringify({ name: "Music", handle: "bad handle" }) });
  assert.equal(invalid.status, 400);
});

test("broadcast channel creation transaction creates the owner membership", async t => {
  const statements = [];
  const channel = { id: channelId, name: "Music", handle: "music_updates", description: "Music news", owner_id: userId };
  const db = {
    query: async sql => authQueries(sql) || { rows: [], rowCount: 0 },
    connect: async () => ({
      query: async (sql) => {
        statements.push(sql);
        if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [], rowCount: 0 };
        if (sql.includes("INSERT INTO social_broadcast_channels")) return { rows: [channel], rowCount: 1 };
        if (sql.includes("INSERT INTO social_broadcast_channel_members")) return { rows: [{ channel_id: channelId }], rowCount: 1 };
        throw new Error("Unexpected channel creation query: " + sql);
      },
      release: () => {}
    })
  };
  const base = await startServer(t, db);
  const response = await fetch(base + "/channels", { method: "POST", headers: { authorization: authorization(), "content-type": "application/json" }, body: JSON.stringify({ name: channel.name, handle: channel.handle, description: channel.description }) });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.channel.role, "owner");
  assert.equal(body.channel.id, channelId);
  assert.ok(statements.includes("BEGIN") && statements.includes("COMMIT"));
});

test("only channel owners and admins can publish channel updates", async t => {
  const db = { query: async sql => {
    const auth = authQueries(sql); if (auth) return auth;
    if (sql.includes("SELECT c.id FROM social_broadcast_channels")) return { rows: [], rowCount: 0 };
    throw new Error("Unexpected query: " + sql);
  }};
  const base = await startServer(t, db);
  const response = await fetch(base + "/channels/" + channelId + "/posts", { method: "POST", headers: { authorization: authorization(), "content-type": "application/json" }, body: JSON.stringify({ body: "A channel update" }) });
  assert.equal(response.status, 403);
});

test("broadcast channel page exposes the complete creator and subscriber flow in three languages", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const vm = require("node:vm");
  const root = path.join(__dirname, "..", "..");
  const page = fs.readFileSync(path.join(root, "social-channels.html"), "utf8");
  const scripts = [...page.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)].map(m => m[1].trim()).filter(Boolean);
  assert.ok(scripts.length > 0);
  for (const [index, source] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(source, { filename: "social-channels-" + index + ".js" }));
  for (const route of ["/channels/discover", "/channels/mine", "/channels/", "/posts", "/subscribe"]) assert.ok(page.includes(route), "missing channel UI route " + route);
  for (const locale of ["om:", "am:", "en:"]) assert.ok(page.includes(locale), "missing channel locale " + locale);
  const social = fs.readFileSync(path.join(root, "social.html"), "utf8");
  assert.match(social, /href="\\/social-channels\\.html"/);
  assert.doesNotMatch(social, /data-coming-soon="channels"/);
  const routes = fs.readFileSync(path.join(root, "server", "social", "routes.js"), "utf8");
  for (const route of ['router.get("/channels/discover"', 'router.get("/channels/mine"', 'router.post("/channels"', 'router.post("/channels/:id/subscribe"', 'router.post("/channels/:id/posts"']) assert.ok(routes.includes(route), "missing broadcast channel API " + route);
  const migration = fs.readFileSync(path.join(root, "server", "schema", "031_ethio_social_broadcast_channels.sql"), "utf8");
  for (const table of ["social_broadcast_channels", "social_broadcast_channel_members", "social_broadcast_channel_posts"]) assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS " + table));
});
