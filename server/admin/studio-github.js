"use strict";

const express = require("express");
const crypto = require("node:crypto");
const { recordSecurityEvent } = require("./audit");

const router = express.Router();
const OWNER = "mirexf2024-tech";
const REPO = "ethio-one";
const BASE_BRANCH = "main";
const ALLOWED_FILES = new Set(["index.html", "social.html", "auth.html", "chat.html", "tube.html", "studio.html"]);
const API = "https://api.github.com";

function tokenFrom(req) {
  return String((req.app.locals.authEnv || process.env).GITHUB_STUDIO_TOKEN || "").trim();
}
function safePath(value) {
  return typeof value === "string" && ALLOWED_FILES.has(value);
}
async function github(path, token, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error("GitHub request failed");
    error.status = response.status;
    throw error;
  }
  return data;
}
function unavailable(res) {
  return res.status(503).json({
    error: "GitHub integration is not configured. Add GITHUB_STUDIO_TOKEN to the API service environment.",
    code: "GITHUB_NOT_CONFIGURED"
  });
}

router.get("/status", (req, res) => {
  return res.set("Cache-Control", "no-store").json({
    configured: !!tokenFrom(req),
    repository: OWNER + "/" + REPO,
    baseBranch: BASE_BRANCH,
    allowedFiles: [...ALLOWED_FILES],
    mode: "pull_request_only"
  });
});

router.get("/files", async (req, res) => {
  const path = req.query.path;
  if (!safePath(path)) return res.status(400).json({ error: "This file is not available in Studio." });
  const token = tokenFrom(req);
  if (!token) return unavailable(res);
  try {
    const file = await github("/repos/" + OWNER + "/" + REPO + "/contents/" + encodeURIComponent(path) + "?ref=" + BASE_BRANCH, token);
    if (file.type !== "file" || typeof file.content !== "string") return res.status(404).json({ error: "File not found." });
    const content = Buffer.from(file.content.replace(/\n/g, ""), "base64").toString("utf8");
    return res.set("Cache-Control", "no-store").json({ path, content, sha: file.sha, size: file.size, branch: BASE_BRANCH });
  } catch {
    return res.status(502).json({ error: "Could not read the GitHub file." });
  }
});

router.post("/pull-request", async (req, res) => {
  const path = req.body?.path;
  const content = req.body?.content;
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!safePath(path)) return res.status(400).json({ error: "This file is not available in Studio." });
  if (typeof content !== "string" || !content.trim() || Buffer.byteLength(content, "utf8") > 300000) {
    return res.status(400).json({ error: "File content is empty or exceeds the 300 KB limit." });
  }
  if (message.length < 5 || message.length > 120 || /[\r\n]/.test(message)) {
    return res.status(400).json({ error: "Enter a short commit message (5–120 characters)." });
  }
  const token = tokenFrom(req);
  if (!token) return unavailable(res);

  const branch = "studio/" + path.replace(/\.html$/, "") + "-" +
    new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-" +
    crypto.randomBytes(3).toString("hex");
  try {
    const base = await github("/repos/" + OWNER + "/" + REPO + "/git/ref/heads/" + BASE_BRANCH, token);
    await github("/repos/" + OWNER + "/" + REPO + "/git/refs", token, {
      method: "POST",
      body: JSON.stringify({ ref: "refs/heads/" + branch, sha: base.object.sha })
    });
    const current = await github("/repos/" + OWNER + "/" + REPO + "/contents/" + encodeURIComponent(path) + "?ref=" + BASE_BRANCH, token);
    await github("/repos/" + OWNER + "/" + REPO + "/contents/" + encodeURIComponent(path), token, {
      method: "PUT",
      body: JSON.stringify({ message, content: Buffer.from(content, "utf8").toString("base64"), branch, sha: current.sha })
    });
    const pr = await github("/repos/" + OWNER + "/" + REPO + "/pulls", token, {
      method: "POST",
      body: JSON.stringify({
        title: "Studio draft: " + path,
        body: [
          "## ETHIO ONE Studio change",
          "- File: " + path,
          "- Source: authenticated ETHIO ONE Studio",
          "- Safety: isolated on a branch; production is unchanged until review and merge.",
          "- Run mobile, authentication, and page regression checks before merging."
        ].join("\n"),
        head: branch,
        base: BASE_BRANCH,
        draft: true
      })
    });
    await recordSecurityEvent(req, {
      type: "studio_github_draft_created",
      severity: "info",
      userId: req.superAdmin?.id || null,
      metadata: { repository: OWNER + "/" + REPO, file: path, branch, pull_request: pr.number }
    });
    return res.status(201).set("Cache-Control", "no-store").json({
      ok: true, branch, pullRequestNumber: pr.number, pullRequestUrl: pr.html_url,
      state: pr.state, draft: pr.draft, file: path
    });
  } catch {
    return res.status(502).json({
      error: "GitHub could not save this draft. Check repository permissions and try again.",
      code: "GITHUB_WRITE_FAILED"
    });
  }
});

module.exports = router;
