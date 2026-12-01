"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const router = require("../social/routes");

async function withServer(query) {
  const app = express();
  app.locals.authEnv = {};
  app.locals.db = { query };
  app.use("/social", router);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  const address = server.address();
  return {
    request: (path) => fetch(`http://127.0.0.1:${address.port}${path}`),
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  };
}

test("trending hashtags are public-only, block-aware and bounded", async () => {
  let captured;
  const fixture = await withServer(async (sql, values) => {
    captured = { sql, values };
    return { rows: [{ tag: "ethiopia", post_count: 4, latest_post_at: "2026-12-01T10:00:00.000Z" }] };
  });
  try {
    const response = await fixture.request("/social/trending/hashtags?days=999&limit=999");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.periodDays, 30);
    assert.equal(body.hashtags[0].tag, "ethiopia");
    assert.equal(captured.values[0], 30);
    assert.equal(captured.values[1], null);
    assert.equal(captured.values[2], 15);
    assert.match(captured.sql, /p\.visibility='public'/);
    assert.match(captured.sql, /profile_visibility,'public'\)='public'/);
    assert.match(captured.sql, /social_blocks/);
    assert.match(captured.sql, /regexp_matches/);
  } finally {
    await fixture.close();
  }
});

test("trending hashtags return a safe service error when the database fails", async () => {
  const fixture = await withServer(async () => { throw new Error("database details must not leak"); });
  try {
    const response = await fixture.request("/social/trending/hashtags");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Trending hashtags are temporarily unavailable." });
  } finally {
    await fixture.close();
  }
});
