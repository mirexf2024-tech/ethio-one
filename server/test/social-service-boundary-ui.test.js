"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const page=fs.readFileSync(path.join(__dirname,"..","..","social.html"),"utf8");
test("Social keeps a clear Chat handoff without embedding legacy messenger or call UI",()=>{assert.match(page,/id="messagesBtn" href="\/chat\.html"/);assert.doesNotMatch(page,/messenger-dialog|messenger-layout|messenger-sidebar|call-dialog|call-videos|chat-call-actions|remoteCallVideo|localCallVideo|RTCPeerConnection|getUserMedia/);});
test("Social does not expose Live Rooms entry points",()=>{assert.doesNotMatch(page,/Live Rooms|live-rooms|data-coming-soon=["']live/);});
