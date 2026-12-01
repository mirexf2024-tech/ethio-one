"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("post detail page follows the persistent Ethio Social language", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-post.html"), "utf8");
  assert.match(html, /id="postLanguage"/);
  assert.match(html, /localStorage\.getItem\("ethioSocialLanguage"\)/);
  assert.match(html, /localStorage\.setItem\("ethioSocialLanguage",postLanguage\)/);
  assert.match(html, /applyPostLanguage\(\)/);
});

test("post detail labels are defined in Afaan Oromoo, Amharic and English", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-post.html"), "utf8");
  const start = html.indexOf("const postWords={");
  const end = html.indexOf("\nlet postLanguage", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const source = html.slice(start, end);
  const keys = ["title","social","chat","services","home","explore","stories","communities","back","promise","communityHint","loading","notFound","noComments","likes","comments","liked","like","comment","saved","save","share","conversation","loadingComments","placeholder","send","copied","unavailable","public","followers"];
  for (const language of ["om", "am", "en"]) {
    const match = source.match(new RegExp("\\b" + language + ":\\{([^}]+)\\}"));
    assert.ok(match, language + " translations should exist");
    for (const key of keys) assert.match(match[1], new RegExp("\\b" + key + ":"));
  }
});

test("post detail rendering and comment states use translated labels", () => {
  const html = fs.readFileSync(path.join(__dirname, "../../social-post.html"), "utf8");
  for (const key of ["noComments","likes","comments","liked","like","comment","saved","save","share","conversation","loadingComments","placeholder","send","copied","unavailable"]) {
    assert.ok(html.includes('pt("' + key + '")'), "post page should translate " + key);
  }
});
