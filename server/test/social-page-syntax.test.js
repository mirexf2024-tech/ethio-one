"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("all inline JavaScript in the Ethio Social page parses", () => {
  const page = fs.readFileSync(path.join(__dirname, "../../social.html"), "utf8");
  const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((source) => source.trim());
  assert.ok(scripts.length > 0, "expected inline scripts in social.html");
  scripts.forEach((source, index) => {
    assert.doesNotThrow(
      () => new vm.Script(source, { filename: "social-inline-" + (index + 1) + ".js" }),
      "inline script " + (index + 1) + " should parse"
    );
  });
});
