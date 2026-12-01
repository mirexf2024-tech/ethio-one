"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("saved posts page follows the persistent Ethio Social language preference", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-saved.html"), "utf8");
  assert.match(html, /id="savedLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",savedLanguage\)/);
  assert.match(html, /applySavedLanguage\(\)/);
});

test("saved posts labels are present in Afaan Oromoo, Amharic and English", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-saved.html"), "utf8");
  const start = html.indexOf("const savedWords={");
  const end = html.indexOf("\nlet savedLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = ["back","space","home","profile","saved","insights","discover","hint","loading","likes","comments","open","remove","savedCount","empty","explore","emptyHint","return","emptySaved"];
  for (const language of ["om","am","en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("saved post cards render translated actions and engagement counts", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-saved.html"), "utf8");
  const start = html.indexOf("function card(p){");
  const end = html.indexOf("\nasync function load", start);
  const card = html.slice(start, end);
  for (const key of ["likes","comments","open","remove"]) assert.ok(card.includes('st("' + key + '")'));
});
