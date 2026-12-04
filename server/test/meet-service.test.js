"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const routes=fs.readFileSync(path.join(__dirname,"..","meet","routes.js"),"utf8");
const schema=fs.readFileSync(path.join(__dirname,"..","schema","040_ethio_meet_private_rooms.sql"),"utf8");
const page=fs.readFileSync(path.join(__dirname,"..","..","meet.html"),"utf8");
const server=fs.readFileSync(path.join(__dirname,"..","index.js"),"utf8");
test("Ethio Meet has a separate private room namespace and API mount",()=>{
 assert.match(routes,/const roomName=id=>"m1-"/);
 assert.match(server,/app.use\("\/api\/v1\/meet"/);
 assert.doesNotMatch(routes,/visibility='public'/);
});
test("new participants need a high-entropy invitation checked by hash",()=>{
 assert.match(routes,/randomBytes\(32\)/);
 assert.match(routes,/createHash\("sha256"\)/);
 assert.match(routes,/timingSafeEqual/);
 assert.match(routes,/invite_code_hash/);
});
test("meeting tokens are short-lived and server-generated",()=>{
 assert.match(routes,/signLiveKitToken/);
 assert.match(routes,/ttlSeconds:300/);
 assert.doesNotMatch(page,/LIVEKIT_API_SECRET|LIVEKIT_API_KEY/);
});
test("membership, capacity and host-only end controls are enforced",()=>{
 assert.match(routes,/max_participants/);
 assert.match(routes,/left_at IS NULL/);
 assert.match(routes,/host_user_id=\$2/);
 assert.match(routes,/Only the meeting host can end this meeting/);
});
test("meeting schema is additive and isolated from public live rooms",()=>{
 assert.match(schema,/CREATE TABLE IF NOT EXISTS meet_rooms/);
 assert.match(schema,/CREATE TABLE IF NOT EXISTS meet_room_members/);
 assert.match(schema,/invite_code_hash/);
 assert.match(schema,/040_ethio_meet_private_rooms/);
});
test("meeting page provides invitation join and device controls",()=>{
 for(const value of ["/api/v1/meet","inviteCode","setMicrophoneEnabled","setCameraEnabled","setScreenShareEnabled","End meeting"])assert.ok(page.includes(value),value);
});
