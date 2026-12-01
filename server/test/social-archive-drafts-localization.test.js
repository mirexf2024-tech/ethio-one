"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("story archive follows shared language and shared Data Saver",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-story-archive.html"),"utf8");
 assert.match(html,/id="archiveLanguage"/);
 assert.match(html,/localStorage\.getItem\("ethioSocialLanguage"\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialLanguage",archiveLanguage\)/);
 assert.match(html,/social-data-saver\.js/);
});

test("story archive labels are complete in all supported languages",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-story-archive.html"),"utf8");
 const start=html.indexOf("const archiveWords={"),end=html.indexOf("\nlet archiveLanguage",start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const source=html.slice(start,end),keys=["title","back","description","loading","noCaption","expired","views","deleteForever","noStories","empty","deleteConfirm","error"];
 for(const language of ["om","am","en"]){const match=source.match(new RegExp("\\b"+language+":\\{([^}]+)\\}"));assert.ok(match);for(const key of keys)assert.match(match[1],new RegExp("\\b"+key+":"))}
});

test("post drafts follow shared language and translate actions and empty state",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-drafts.html"),"utf8");
 assert.match(html,/id="draftLanguage"/);
 assert.match(html,/localStorage\.getItem\("ethioSocialLanguage"\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialLanguage",draftLanguage\)/);
 for(const key of ["mediaPost","followersOnly","publicWhenPublished","updated","attachments","continue","delete","noDrafts","deleteConfirm","error"])assert.ok(html.includes('dt("'+key+'")'),"missing draft translation "+key);
});

test("post draft labels are complete in all supported languages",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-drafts.html"),"utf8");
 const start=html.indexOf("const draftWords={"),end=html.indexOf("\nlet draftLanguage",start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const source=html.slice(start,end),keys=["title","back","hint","loading","mediaPost","followersOnly","publicWhenPublished","updated","attachments","continue","delete","noDrafts","deleteConfirm","error"];
 for(const language of ["om","am","en"]){const match=source.match(new RegExp("\\b"+language+":\\{([^}]+)\\}"));assert.ok(match);for(const key of keys)assert.match(match[1],new RegExp("\\b"+key+":"))}
});
