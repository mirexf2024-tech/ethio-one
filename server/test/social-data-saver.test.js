"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");

test("all Ethio Social media surfaces load the shared data saver controller",()=>{
 const root=path.join(__dirname,"../..");
 for(const page of ["social.html","social-clips.html","social-post.html","social-profile.html","social-saved.html","social-story.html","social-story-highlights.html","social-story-highlight.html"]){
  const html=fs.readFileSync(path.join(root,page),"utf8");
  assert.match(html,/social-data-saver\.js/,"missing shared data saver on "+page);
 }
});

test("data saver delays images, disables video autoplay and restores it when allowed",()=>{
 const source=fs.readFileSync(path.join(__dirname,"../../social-data-saver.js"),"utf8");
 const attributes=new Set(["autoplay"]);
 const video={tagName:"VIDEO",autoplay:true,paused:false,preload:"metadata",dataset:{},hasAttribute:name=>attributes.has(name),removeAttribute:name=>attributes.delete(name),setAttribute:name=>attributes.add(name),pause(){this.paused=true}};
 const image={tagName:"IMG",loading:"eager",decoding:"auto",attributes:{},setAttribute(name,value){this.attributes[name]=value}};
 const document={nodeType:9,documentElement:{dataset:{}},querySelectorAll:()=>[video,image]};
 const values={ethioSocialDataSaver:"on",ethioSocialAutoplay:"on"};
 const localStorage={getItem:key=>values[key]??null};
 const window={addEventListener(){}};
 class MutationObserver{constructor(callback){this.callback=callback}observe(){}}
 vm.runInNewContext(source,{document,localStorage,window,MutationObserver});
 assert.equal(document.documentElement.dataset.ethioDataSaver,"on");
 assert.equal(video.autoplay,false);
 assert.equal(attributes.has("autoplay"),false);
 assert.equal(video.preload,"none");
 assert.equal(video.paused,true);
 assert.equal(image.loading,"lazy");
 assert.equal(image.decoding,"async");
 assert.equal(image.attributes.fetchpriority,"low");
 values.ethioSocialDataSaver="off";
 window.ethioSocialApplyDataSaver();
 assert.equal(video.autoplay,true);
 assert.equal(attributes.has("autoplay"),true);
 assert.equal(video.preload,"metadata");
});

test("autoplay preference remains respected when data saver is turned off",()=>{
 const source=fs.readFileSync(path.join(__dirname,"../../social-data-saver.js"),"utf8");
 const attrs=new Set(["autoplay"]);
 const video={tagName:"VIDEO",autoplay:true,paused:false,preload:"metadata",dataset:{},hasAttribute:n=>attrs.has(n),removeAttribute:n=>attrs.delete(n),setAttribute:n=>attrs.add(n),pause(){this.paused=true}};
 const document={nodeType:9,documentElement:{dataset:{}},querySelectorAll:()=>[video]};
 const values={ethioSocialDataSaver:"on",ethioSocialAutoplay:"off"};
 const localStorage={getItem:key=>values[key]??null};
 const window={addEventListener(){}};
 class MutationObserver{constructor(callback){this.callback=callback}observe(){}}
 vm.runInNewContext(source,{document,localStorage,window,MutationObserver});
 values.ethioSocialDataSaver="off";
 window.ethioSocialApplyDataSaver();
 assert.equal(video.autoplay,false);
 assert.equal(attrs.has("autoplay"),false);
 values.ethioSocialAutoplay="on";
 window.ethioSocialApplyDataSaver();
 assert.equal(video.autoplay,true);
 assert.equal(attrs.has("autoplay"),true);
});

test("Social settings apply data saver and autoplay changes immediately",()=>{
 const html=fs.readFileSync(path.join(__dirname,"../../social.html"),"utf8");
 assert.match(html,/localStorage\.setItem\("ethioSocialDataSaver".*window\.ethioSocialApplyDataSaver\?\.\(\)/);
 assert.match(html,/localStorage\.setItem\("ethioSocialAutoplay".*window\.ethioSocialApplyDataSaver\?\.\(\)/);
});
