"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");

const pages=[
 "social.html","social-post.html","social-profile.html","social-saved.html",
 "social-story.html","social-story-highlights.html","social-story-highlight.html",
 "social-story-archive.html","social-drafts.html","social-analytics.html",
 "social-clips.html","social-polls.html","social-events.html","social-channels.html","social-scheduled.html","social-marketplace.html","social-verification.html","social-verification-review.html","social-creator-memberships.html","moderation.html"
];

test("all Ethio Social page inline scripts parse successfully",()=>{
 const root=path.join(__dirname,"../..");
 for(const page of pages){
  const html=fs.readFileSync(path.join(root,page),"utf8");
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
   .map(match=>match[1].trim()).filter(Boolean);
  assert.ok(scripts.length>0,"expected inline script in "+page);
  for(const [index,source] of scripts.entries()){
   assert.doesNotThrow(()=>new vm.Script(source,{filename:page+"#script-"+index}),page+" inline script "+index+" should parse");
  }
 }
});
