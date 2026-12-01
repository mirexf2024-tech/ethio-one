"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Ethio Social feed labels are defined in all supported languages", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social.html"), "utf8");
  const start = html.indexOf("const socialFeedLabels={");
  const end = html.indexOf("\nfunction socialFeedText", start);
  assert.notEqual(start, -1, "feed translation dictionary should exist");
  assert.notEqual(end, -1, "feed translation helper should follow the dictionary");
  const source = html.slice(start, end);
  const required = [
    "public", "followers", "likes", "comments", "views", "like", "liked",
    "love", "care", "haha", "wow", "sad", "angry", "comment", "saved",
    "save", "share", "writeComment", "send", "reach", "impressions", "engagement"
  ];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " feed translations should exist");
    for (const key of required) {
      assert.match(match[1], new RegExp("\\b" + key + ":"));
    }
  }
});

test("post cards use translated labels for visibility, reactions, metrics and actions", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social.html"), "utf8");
  const start = html.indexOf("function card(p){");
  const end = html.indexOf("\nfunction renderComments", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const card = html.slice(start, end);
  for (const key of [
    "public", "followers", "likes", "comments", "views", "like", "liked",
    "love", "care", "haha", "wow", "sad", "angry", "comment", "saved",
    "save", "share", "writeComment", "send", "reach", "impressions", "engagement"
  ]) {
    assert.ok(card.includes('socialFeedText("' + key + '")'), "card should translate " + key);
  }
  assert.doesNotMatch(card, /"Followers"|"Public"|" Comments"|" Likes"|"Write a comment…"|"↗ Share"/);
});
