"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("public social profile page exposes a persistent three-language selector", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-profile.html"), "utf8");
  assert.match(html, /id="profileLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",profileLanguage\)/);
  assert.match(html, /applyProfileLanguage\(\)/);
});

test("public profile labels used by the profile and post cards exist in all languages", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-profile.html"), "utf8");
  const start = html.indexOf("const profileWords={");
  const end = html.indexOf("\nlet profileLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = [
    "social", "chat", "services", "home", "explore", "stories", "back",
    "highlights", "manageHighlights", "posts", "followers", "following",
    "community", "promise", "communityHint", "likes", "comments", "views",
    "openPost", "backFeed", "follow", "share", "postsShown", "noPosts",
    "notFound", "unavailable", "copied", "profileTitle"
  ];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("profile post cards and actions use translated labels rather than fixed English", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-profile.html"), "utf8");
  const start = html.indexOf("function postCard(p){");
  const end = html.indexOf("\nasync function boot", start);
  const card = html.slice(start, end);
  for (const key of ["likes", "comments", "views", "openPost", "backFeed"]) {
    assert.ok(card.includes('pt("' + key + '")'));
  }
  assert.match(html, /textContent=following\?pt\("following"\):pt\("follow"\)/);
});
