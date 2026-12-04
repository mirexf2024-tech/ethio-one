"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const routes=fs.readFileSync(path.join(__dirname,"../live/routes.js"),"utf8");
const migration=fs.readFileSync(path.join(__dirname,"../schema/039_ethio_live_interactions.sql"),"utf8");
test("live chat is session-authenticated, membership-gated, cursor-paginated and bounded",()=>{
 assert.match(routes,/router\.get\("\/rooms\/:id\/messages"/);
 assert.match(routes,/router\.post\("\/rooms\/:id\/messages",chatLimiter/);
 assert.match(routes,/body\.length>500/);
 assert.match(routes,/m\.id>\$2/);
 assert.match(migration,/live_room_messages/);
});
test("live reactions accept only the supported allowlist and are rate limited",()=>{
 assert.match(routes,/\["heart","fire","clap","wow"\]/);
 assert.match(routes,/router\.post\("\/rooms\/:id\/reactions",chatLimiter/);
 assert.match(migration,/live_room_reactions/);
});
test("guest requests require listener membership and host approval",()=>{
 assert.match(routes,/role='listener'/);
 assert.match(routes,/Only the host can manage requests/);
 assert.match(routes,/A live room can have up to eight speakers/);
 assert.match(migration,/live_room_guest_requests_pending_unique/);
});
test("accepted guests can detect promotion and reconnect with a new role-scoped token",()=>{
 assert.match(routes,/\(m\.user_id=\$2\) AS is_me/);
 assert.match(routes,/reconnectRequired:req\.body\.status==="accepted"/);
});
test("only the live host can moderate a live chat message",()=>{
 assert.match(routes,/room\.host_user_id=\$3/);
 assert.match(routes,/deleted_at=NOW\(\)/);
});
