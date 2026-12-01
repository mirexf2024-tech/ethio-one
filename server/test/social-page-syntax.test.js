"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

for (const pageName of ["social.html", "chat.html"]) {
  test("all inline JavaScript in " + pageName + " parses", () => {
    const page = fs.readFileSync(path.join(__dirname, "../../" + pageName), "utf8");
    const scripts = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((match) => match[1])
      .filter((source) => source.trim());
    assert.ok(scripts.length > 0, "expected inline scripts in " + pageName);
    scripts.forEach((source, index) => {
      assert.doesNotThrow(
        () => new vm.Script(source, { filename: pageName + "-inline-" + (index + 1) + ".js" }),
        pageName + " inline script " + (index + 1) + " should parse"
      );
    });
  });
}


test("private community UI exposes visibility and invite-link handoff", () => {
  const page = fs.readFileSync(path.join(__dirname, "../../social.html"), "utf8");
  assert.match(page, /id="communityVisibility"/);
  assert.match(page, /function communityInviteUrl/);
  assert.match(page, /communityInviteCopy/);
  assert.match(page, /inviteParams=new URLSearchParams/);
});
