"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

test("creator analytics page follows the saved Social language",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-analytics.html"),"utf8");
 assert.match(html,/id="analyticsLanguage"/);
 assert.match(html,/localStorage\.getItem\("ethioSocialLanguage"\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialLanguage",analyticsLanguage\)/);
 assert.match(html,/applyAnalyticsLanguage\(\)/);
});

test("creator analytics labels are defined in all three languages",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-analytics.html"),"utf8");
 const start=html.indexOf("const analyticsWords={"),end=html.indexOf("\nlet analyticsLanguage",start);
 assert.notEqual(start,-1);assert.notEqual(end,-1);
 const source=html.slice(start,end);
 const keys=["title","social","chat","services","space","feed","create","profile","stories","back","description","overview","periodHint","period","days7","days30","days90","engagement","note","understanding","understandingHint","reach","unique","impressions","displays","videoViews","plays","engagementRate","interactionsReach","likes","comments","shares","saves","total","loading","noData","signIn","unavailable","home","explore"];
 for(const language of ["om","am","en"]){const match=source.match(new RegExp("\\b"+language+":\\{([^}]+)\\}"));assert.ok(match);for(const key of keys)assert.match(match[1],new RegExp("\\b"+key+":"))}
});

test("analytics metrics, period selection and empty states use translated labels",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social-analytics.html"),"utf8");
 for(const key of ["reach","impressions","videoViews","engagementRate","likes","comments","shares","saves","total","loading","noData","signIn","unavailable"])assert.ok(html.includes('at("'+key+'")'),"missing analytics translation "+key);
 assert.match(html,/analyticsProfile[^\n]+social\.html#profileBox/);
});
