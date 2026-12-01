"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const route = fs.readFileSync(path.join(root, "server", "admin", "studio-github.js"), "utf8");
const admin = fs.readFileSync(path.join(root, "server", "admin", "routes.js"), "utf8");
const studio = fs.readFileSync(path.join(root, "studio.html"), "utf8");
const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf8");

test("Studio GitHub API is mounted behind the Super Admin gate", () => {
  assert.ok(admin.includes("router.use(requireSuperAdmin);"));
  assert.ok(admin.includes('router.use("/studio-github", require("./studio-github"));'));
});

test("Studio GitHub API reads its credential only from server environment", () => {
  assert.ok(route.includes("GITHUB_STUDIO_TOKEN"));
  assert.ok(route.includes("req.app.locals.authEnv || process.env"));
  assert.ok(envExample.includes("GITHUB_STUDIO_TOKEN="));
  assert.ok(!studio.includes("GITHUB_STUDIO_TOKEN="));
});

test("Studio GitHub API restricts editable pages to the approved allowlist", () => {
  for (const file of ["index.html", "social.html", "auth.html", "chat.html", "tube.html", "studio.html"]) {
    assert.ok(route.includes('"' + file + '"'));
  }
  assert.ok(route.includes("ALLOWED_FILES.has(value)"));
  assert.ok(route.includes("Buffer.byteLength(content, \"utf8\") > 300000"));
});

test("Studio GitHub saves create an isolated draft pull request, never write to main", () => {
  assert.ok(route.includes('BASE_BRANCH = "main"'));
  assert.ok(route.includes('method: "POST"'));
  assert.ok(route.includes('branch, sha: current.sha'));
  assert.ok(route.includes("draft: true"));
  assert.ok(route.includes('"/git/refs"'));
  assert.ok(route.includes('"/pulls"'));
});

test("Studio exposes source loading and draft PR controls without exposing a GitHub token", () => {
  assert.ok(studio.includes('id="tab-github"'));
  assert.ok(studio.includes('id="githubLoad"'));
  assert.ok(studio.includes('id="githubCreatePr"'));
  assert.ok(studio.includes("/api/v1/admin/studio-github/pull-request"));
  assert.ok(studio.includes("ethioOneAccessToken"));
  assert.ok(!studio.includes("Authorization: Bearer GITHUB_STUDIO_TOKEN"));
});
