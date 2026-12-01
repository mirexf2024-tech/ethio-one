"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const router = require("../social/routes");

const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000004";
const reportId = "00000000-0000-4000-8000-000000000005";
const postId = "00000000-0000-4000-8000-000000000006";
const secret = "social-moderation-test-secret";

function authorization() {
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ sub: userId, sid: sessionId, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+300 });
  const signature = crypto.createHmac("sha256", secret).update(header+"."+payload).digest("base64url");
  return "Bearer "+header+"."+payload+"."+signature;
}

async function withServer(db) {
  const app = express();
  app.locals.authEnv = { ACCESS_TOKEN_SECRET: secret };
  app.locals.db = db;
  app.use(express.json());
  app.use("/social", router);
  const server = await new Promise(resolve => { const instance=app.listen(0,"127.0.0.1",()=>resolve(instance)); });
  return {
    request:(path,options={})=>fetch("http://127.0.0.1:"+server.address().port+"/social"+path,{
      ...options,headers:{authorization:authorization(),"content-type":"application/json",...(options.headers||{})}
    }),
    close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))
  };
}

function baseQuery(sql) {
  if(sql.includes("FROM auth_sessions s JOIN users u"))return {rows:[{id:sessionId}]};
  if(sql.includes("FROM users WHERE id=$1 AND status='active'"))return {rows:[{id:userId}]};
  return null;
}

test("moderation queue and decisions reject accounts without moderator roles", async()=>{
  let connectCalls=0;
  const db={query:async sql=>{
    const auth=baseQuery(sql);if(auth)return auth;
    if(sql.includes("FROM user_roles"))return {rowCount:0,rows:[]};
    throw new Error("Unexpected query: "+sql);
  },connect:async()=>{connectCalls++;throw new Error("Non-moderator must not open a transaction")} };
  const fixture=await withServer(db);
  try{
    const list=await fixture.request("/moderation/reports");
    assert.equal(list.status,403);
    const update=await fixture.request("/moderation/reports/"+reportId,{method:"PATCH",body:JSON.stringify({status:"actioned",action:"remove_target"})});
    assert.equal(update.status,403);
    assert.equal(connectCalls,0);
  }finally{await fixture.close()}
});

test("moderators can remove a reported post and the decision is audited", async()=>{
  const calls=[];
  const db={query:async(sql)=>{
    const auth=baseQuery(sql);if(auth)return auth;
    if(sql.includes("FROM user_roles"))return {rowCount:1,rows:[{ok:1}]};
    if(sql.includes("INSERT INTO security_events")){calls.push("audit");return {rowCount:1,rows:[]};}
    throw new Error("Unexpected pool query: "+sql);
  },connect:async()=>({
    query:async(sql)=>{
      calls.push(sql);
      if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return {rowCount:0,rows:[]};
      if(sql.includes("SELECT target_type,target_id FROM social_reports"))return {rowCount:1,rows:[{target_type:"post",target_id:postId}]};
      if(sql.includes("UPDATE social_posts SET status='removed'"))return {rowCount:1,rows:[{id:postId}]};
      if(sql.includes("UPDATE social_reports SET status=$2"))return {rowCount:1,rows:[{id:reportId,status:"actioned"}]};
      throw new Error("Unexpected transaction query: "+sql);
    },release:()=>calls.push("release")
  })};
  const fixture=await withServer(db);
  try{
    const response=await fixture.request("/moderation/reports/"+reportId,{method:"PATCH",body:JSON.stringify({status:"actioned",action:"remove_target"})});
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.targetRemoved,true);
    assert.ok(calls.some(x=>String(x).includes("UPDATE social_posts SET status='removed'")));
    assert.ok(calls.includes("COMMIT"));
    assert.ok(calls.includes("audit"));
    assert.ok(calls.includes("release"));
  }finally{await fixture.close()}
});

test("moderators cannot remove user accounts through content moderation", async()=>{
  const calls=[];
  const db={query:async(sql)=>{
    const auth=baseQuery(sql);if(auth)return auth;
    if(sql.includes("FROM user_roles"))return {rowCount:1,rows:[{ok:1}]};
    throw new Error("Unexpected pool query: "+sql);
  },connect:async()=>({
    query:async(sql)=>{
      calls.push(sql);
      if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return {rowCount:0,rows:[]};
      if(sql.includes("SELECT target_type,target_id FROM social_reports"))return {rowCount:1,rows:[{target_type:"user",target_id:postId}]};
      throw new Error("Unexpected transaction query: "+sql);
    },release:()=>{}
  })};
  const fixture=await withServer(db);
  try{
    const response=await fixture.request("/moderation/reports/"+reportId,{method:"PATCH",body:JSON.stringify({status:"actioned",action:"remove_target"})});
    assert.equal(response.status,400);
    assert.ok(calls.includes("ROLLBACK"));
    assert.ok(!calls.some(x=>String(x).includes("UPDATE social_posts")));
  }finally{await fixture.close()}
});
