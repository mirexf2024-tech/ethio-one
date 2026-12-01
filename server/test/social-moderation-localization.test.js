"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("moderation workspace follows Ethio Social's saved language",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../moderation.html"),"utf8");
 assert.match(html,/id="moderationLanguage"/);
 assert.match(html,/localStorage\.getItem\("ethioSocialLanguage"\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialLanguage",moderationLanguage\)/);
 assert.match(html,/applyModerationLanguage\(\)/);
});

test("moderation workspace labels are complete in Afaan Oromoo, Amharic and English",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../moderation.html"),"utf8");
 const start=html.indexOf("const moderationWords={"),end=html.indexOf("\nlet moderationLanguage",start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const source=html.slice(start,end);
 const keys=["title","back","description","loadingQueue","loadingReports","noOpen","newReports","report","id","submitted","reportedItem","notAvailable","details","noDetails","reviewing","action","remove","dismiss","markReview","openCount","accessFailed","confirmRemove","confirmApprove","confirmDismiss","status"];
 for(const language of ["om","am","en"]){const match=source.match(new RegExp("\\b"+language+":\\{([^}]+)\\}"));assert.ok(match);for(const key of keys)assert.match(match[1],new RegExp("\\b"+key+":"))}
});

test("moderation report cards and decisions use translated labels",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../moderation.html"),"utf8");
 for(const key of ["noOpen","newReports","report","id","submitted","reportedItem","notAvailable","details","noDetails","markReview","action","remove","dismiss","openCount","accessFailed","confirmRemove","confirmApprove","confirmDismiss"])assert.ok(html.includes('mt("'+key+'")'),"missing translated moderation label "+key);
});
