"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("story highlights manager follows the saved Ethio Social language", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlights.html"), "utf8");
  assert.match(html, /id="highlightsLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",highlightsLanguage\)/);
  assert.match(html, /applyHighlightsLanguage\(\)/);
});

test("story highlight management labels exist in all three supported languages", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlights.html"), "utf8");
  const start = html.indexOf("const highlightWords={");
  const end = html.indexOf("\nlet highlightsLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = ["title","back","description","createTitle","titlePlaceholder","loadingStories","loadingHighlights","chooseHint","create","yourHighlights","withoutCaption","active","archived","views","stories","view","rename","delete","noStories","max20","noHighlights","deleteConfirm","renamePrompt"];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("story highlights manager translates story state and management actions", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-story-highlights.html"), "utf8");
  for (const key of ["withoutCaption","active","archived","views","stories","view","rename","delete","noStories","max20","noHighlights","deleteConfirm","renamePrompt"]) {
    assert.ok(html.includes('ht("' + key + '")'), "manager should translate " + key);
  }
});
