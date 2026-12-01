"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"..","..");
for(const file of ["social.html","staging/social.html"]){
 test("Social page does not advertise or own Live Rooms: "+file,()=>{
  const html=fs.readFileSync(path.join(root,file),"utf8");
  assert.doesNotMatch(html,/data-coming-soon=["']live["']/i);
  assert.doesNotMatch(html,/data-i18n=["']liveRooms["']/i);
  assert.doesNotMatch(html,/liveRooms\s*:/i);
 });
}
