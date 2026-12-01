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
    request: (path) => fetch("http://127.0.0.1:" + address.port + path),
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  };
}

test("For You feed ranks fresh, relevant and engaged public posts with bounded limits", async () => {
  let captured;
  const fixture = await withServer(async (sql, values) => {
    captured = { sql, values };
    return { rows: [{ id: "00000000-0000-4000-8000-000000000001", body: "hello" }] };
  });
  try {
    const response = await fixture.request("/social/feed?limit=500&feed=all");
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.posts[0].body, "hello");
    assert.equal(body.posts[0].feed_score, undefined);
    assert.equal(captured.values[0], null);
    assert.equal(captured.values[1], 30);
    assert.equal(captured.values[2], "all");
    assert.match(captured.sql, /ranked_posts/);
    assert.match(captured.sql, /feed_score/);
    assert.match(captured.sql, /LN\(1\.0\+like_count\)/);
    assert.match(captured.sql, /social_follows/);
    assert.match(captured.sql, /p\.visibility='public'/);
    assert.match(captured.sql, /social_blocks/);
    assert.match(captured.sql, /ORDER BY CASE WHEN \$3::text='following' THEN 0\.0 ELSE feed_score END DESC/);
  } finally {
    await fixture.close();
  }
});

test("For You feed cursor pagination uses the score and stable tie-breakers", async () => {
  let captured;
  const cursor = "00000000-0000-4000-8000-000000000002";
  const fixture = await withServer(async (sql, values) => {
    captured = { sql, values };
    return { rows: [] };
  });
  try {
    const response = await fixture.request("/social/feed?feed=all&before=" + cursor);
    assert.equal(response.status, 200);
    assert.equal(captured.values[4], cursor);
    assert.match(captured.sql, /\(feed_score,created_at,id\) < \(SELECT feed_score,created_at,id FROM ranked_posts WHERE id=\$5\)/);
  } finally {
    await fixture.close();
  }
});

test("Following feed remains chronological and keeps compatible cursor paging", async () => {
  let captured;
  const cursor = "00000000-0000-4000-8000-000000000003";
  const fixture = await withServer(async (sql, values) => {
    captured = { sql, values };
    return { rows: [] };
  });
  try {
    const response = await fixture.request("/social/feed?feed=following&before=" + cursor);
    assert.equal(response.status, 200);
    assert.equal(captured.values[2], "following");
    assert.equal(captured.values[4], cursor);
    assert.match(captured.sql, /\(created_at,id\) < \(SELECT created_at,id FROM ranked_posts WHERE id=\$5\)/);
  } finally {
    await fixture.close();
  }
});
