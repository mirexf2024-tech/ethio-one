"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("story highlight viewer follows the saved Ethio Social language", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlight.html"), "utf8");
  assert.match(html, /id="highlightViewerLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",highlightViewerLanguage\)/);
  assert.match(html, /applyHighlightViewerLanguage\(\)/);
});

test("story highlight viewer controls and states have three-language translations", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlight.html"), "utf8");
  const start = html.indexOf("const highlightViewerWords={");
  const end = html.indexOf("\nlet highlightViewerLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = ["title","close","loading","pause","resume","previous","next","end","unavailable"];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("highlight viewer dynamic playback controls and end state use translations", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlight.html"), "utf8");
  for (const key of ["pause","resume","previous","next","end","unavailable"]) {
    assert.ok(html.includes('hv("' + key + '")'), "viewer should translate " + key);
  }
});
