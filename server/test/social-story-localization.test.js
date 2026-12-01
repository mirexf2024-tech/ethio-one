"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("story viewer language selector follows Ethio Social's saved language", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story.html"), "utf8");
  assert.match(html, /id="storyLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",storyLanguage\)/);
  assert.match(html, /applyStoryLanguage\(\)/);
});

test("story viewer controls and reply states are translated in all languages", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story.html"), "utf8");
  const start = html.indexOf("const storyWords={");
  const end = html.indexOf("\nlet storyLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = ["title","loadingStory","pause","resume","views","close","replies","replyPlaceholder","send","taphelp","viewers","loadingReplies","noReplies","loading","noViews","viewedBy","return","expired"];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("story viewer dynamic reply and viewer messages use translation helpers", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story.html"), "utf8");
  for (const key of ["pause","resume","loadingReplies","noReplies","loading","viewedBy","noViews","expired","return"]) {
    assert.ok(html.includes('sw("' + key + '")'), "story viewer should translate " + key);
  }
});
