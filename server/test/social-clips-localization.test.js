"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("Clips page follows and updates the shared Ethio Social language",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-clips.html"),"utf8");
 assert.match(html,/localStorage\.getItem\("ethioSocialLanguage"\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialLanguage",language\.toLowerCase\(\)\)/);
 assert.match(html,/window\.addEventListener\("storage"/);
 assert.match(html,/applyClipLanguage\(\)/);
});

test("Clips action labels are available in all three languages",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-clips.html"),"utf8");
 const start=html.indexOf("const words={"),end=html.indexOf("\n const tr=",start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const source=html.slice(start,end);
 const keys=["loading","likes","comments","shareAction","likeOrView","readComments","return","tryAgain","communityClip","empty","emptyBody","create","error","back","more","soundOff","soundOn","member","share"];
 for(const language of ["OM","AM","EN"]){const match=source.match(new RegExp(language+":\\{([^}]+)\\}"));assert.ok(match);for(const key of keys)assert.match(match[1],new RegExp("\\b"+key+":"))}
});

test("Clips video markup uses a valid Data Saver-aware preload value",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-clips.html"),"utf8");
 assert.ok(html.includes('preload="'+(dataSaverEnabled()?"none":"metadata")+'"'));
 assert.match(html,/tr\("likes"\)/);
 assert.match(html,/tr\("comments"\)/);
 assert.match(html,/tr\("shareAction"\)/);
});
