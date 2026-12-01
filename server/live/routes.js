"use strict";
const express=require("express"),crypto=require("node:crypto"),rateLimit=require("express-rate-limit");
const {hasActiveSession,accessTokenFromRequest}=require("../auth/session");
const router=express.Router();
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function liveKitConfigured(env=process.env){return Boolean(env.LIVEKIT_URL&&env.LIVEKIT_API_KEY&&env.LIVEKIT_API_SECRET&&String(env.LIVEKIT_API_KEY).length>=4&&String(env.LIVEKIT_API_SECRET).length>=16);}
function roomName(id){if(!uuid(id))throw new TypeError("Invalid room id");return "e1-"+id.replace(/-/g,"");}
function signLiveKitToken({apiKey,apiSecret,identity,name,room,role="listener",roomAdmin=false,ttlSeconds=300}){
 if(!apiKey||!apiSecret||!identity||!room)throw new TypeError("LiveKit token details are incomplete");
 const now=Math.floor(Date.now()/1000),header=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url");
 const payload=Buffer.from(JSON.stringify({iss:apiKey,sub:identity,name:String(name||identity).slice(0,100),nbf:now-5,iat:now,exp:now+Math.min(600,Math.max(60,ttlSeconds)),video:roomAdmin?{room,roomAdmin:true}:{roomJoin:true,room,canPublish:role==="host"||role==="speaker",canSubscribe:true,canPublishData:true}})).toString("base64url");
 const input=header+"."+payload;return input+"."+crypto.createHmac("sha256",apiSecret).update(input).digest("base64url");
}
function tokenPayload(req){
 const env=req.app.locals.authEnv||process.env,token=accessTokenFromRequest(req);if(!token||!env.ACCESS_TOKEN_SECRET)return null;
 const p=token.split(".");if(p.length!==3)return null;
 try{const h=JSON.parse(Buffer.from(p[0],"base64url").toString("utf8"));if(h.alg!=="HS256"||h.typ!=="JWT")return null;
 const expected=crypto.createHmac("sha256",env.ACCESS_TOKEN_SECRET).update(p[0]+"."+p[1]).digest(),actual=Buffer.from(p[2],"base64url");
 if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))return null;
 const d=JSON.parse(Buffer.from(p[1],"base64url").toString("utf8"));return d.sub&&d.sid&&Number.isInteger(d.exp)&&d.exp>Math.floor(Date.now()/1000)?d:null;
 }catch{return null;}
}
async function auth(req,res,next){
 const db=req.app.locals.db;if(!db)return res.status(503).json({error:"Ethio Live is temporarily unavailable."});
 const p=tokenPayload(req);if(!p)return res.status(401).json({error:"Sign in to use Ethio Live."});
 try{if(!await hasActiveSession(db,p,req))return res.status(401).json({error:"Your session has expired."});
 const u=await db.query("SELECT id,username,full_name FROM users WHERE id=$1 AND status='active'",[p.sub]);if(!u.rowCount)return res.status(401).json({error:"Your account is not active."});req.liveUser=u.rows[0];next();
 }catch{return res.status(503).json({error:"Ethio Live authentication is unavailable."});}
}
const limiter=rateLimit({windowMs:60000,limit:12,standardHeaders:"draft-7",legacyHeaders:false,handler:(_q,s)=>s.status(429).json({error:"Please wait before trying again."})});
const liveKitHttpUrl=url=>String(url||"").replace(/^wss:/i,"https:").replace(/^ws:/i,"http:").replace(/\/+$/,"");
async function deleteLiveKitRoom(env,name){
 if(!liveKitConfigured(env))return false;
 const token=signLiveKitToken({apiKey:env.LIVEKIT_API_KEY,apiSecret:env.LIVEKIT_API_SECRET,identity:"ethio-one-system",name:"Ethio One",room:name,roomAdmin:true,ttlSeconds:120});
 try{const r=await fetch(liveKitHttpUrl(env.LIVEKIT_URL)+"/twirp/livekit.RoomService/DeleteRoom",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({room:name}),signal:AbortSignal.timeout(8000)});return r.ok||r.status===404;}catch{return false;}
}
router.use(auth);
router.get("/config",async(req,res)=>{const env=req.app.locals.authEnv||process.env;try{const schema=await req.app.locals.db.query("SELECT to_regclass('public.live_rooms') IS NOT NULL AS ready");const schemaReady=Boolean(schema.rows[0]?.ready),credentialsReady=liveKitConfigured(env);res.set("Cache-Control","no-store").json({enabled:credentialsReady&&schemaReady,credentialsReady,schemaReady,liveKitUrl:credentialsReady?env.LIVEKIT_URL:null,maxSpeakers:8,tokenLifetimeSeconds:300});}catch{res.status(503).json({error:"Ethio Live setup status could not be checked."});}});
router.get("/rooms",async(req,res)=>{try{const r=await req.app.locals.db.query("SELECT r.id,r.title,r.description,r.created_at,r.expires_at,u.username AS host_name,(SELECT COUNT(*)::int FROM live_room_members m WHERE m.room_id=r.id AND m.left_at IS NULL) AS participant_count FROM live_rooms r JOIN users u ON u.id=r.host_user_id WHERE r.status='live' AND r.visibility='public' AND r.expires_at>NOW() ORDER BY r.created_at DESC LIMIT 40");res.set("Cache-Control","no-store").json({rooms:r.rows});}catch{res.status(503).json({error:"Live rooms could not be loaded."});}});
router.post("/rooms",limiter,async(req,res)=>{
 const env=req.app.locals.authEnv||process.env;if(!liveKitConfigured(env))return res.status(503).json({error:"Live streaming is not configured. The service administrator must add the LiveKit server credentials."});
 const title=typeof req.body?.title==="string"?req.body.title.trim():"",description=typeof req.body?.description==="string"?req.body.description.trim():"";
 if(title.length<3||title.length>90||description.length>500)return res.status(400).json({error:"Enter a room title (3–90 characters) and a description under 500 characters."});
 const db=req.app.locals.db,c=await db.connect(),id=crypto.randomUUID();
 try{await c.query("BEGIN");const r=await c.query("INSERT INTO live_rooms(id,room_name,title,description,host_user_id,status,visibility,expires_at) VALUES($1,$2,$3,$4,$5,'live','public',NOW()+INTERVAL '3 hours') RETURNING id,title,description,created_at,expires_at",[id,roomName(id),title,description,req.liveUser.id]);
 await c.query("INSERT INTO live_room_members(room_id,user_id,role) VALUES($1,$2,'host')",[id,req.liveUser.id]);await c.query("COMMIT");
 const token=signLiveKitToken({apiKey:env.LIVEKIT_API_KEY,apiSecret:env.LIVEKIT_API_SECRET,identity:req.liveUser.id,name:req.liveUser.full_name||req.liveUser.username,room:roomName(id),role:"host"});
 return res.status(201).json({room:r.rows[0],token,liveKitUrl:env.LIVEKIT_URL,role:"host"});
 }catch{await c.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"The live room could not be created."});}finally{c.release();}
});
router.post("/rooms/:id/join",limiter,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid live room."});const env=req.app.locals.authEnv||process.env;if(!liveKitConfigured(env))return res.status(503).json({error:"Live streaming is not configured."});
 const c=await req.app.locals.db.connect();
 try{await c.query("BEGIN");const found=await c.query("SELECT id,room_name,title FROM live_rooms WHERE id=$1 AND status='live' AND expires_at>NOW() FOR UPDATE",[req.params.id]);
 if(!found.rowCount){await c.query("ROLLBACK");return res.status(404).json({error:"This live room has ended or expired."});}
 const prior=await c.query("SELECT role,left_at FROM live_room_members WHERE room_id=$1 AND user_id=$2 FOR UPDATE",[req.params.id,req.liveUser.id]);
 const role=prior.rowCount&&!prior.rows[0].left_at?prior.rows[0].role:"listener";
 if(prior.rowCount)await c.query("UPDATE live_room_members SET role=$3,joined_at=NOW(),left_at=NULL WHERE room_id=$1 AND user_id=$2",[req.params.id,req.liveUser.id,role]);
 else await c.query("INSERT INTO live_room_members(room_id,user_id,role) VALUES($1,$2,'listener')",[req.params.id,req.liveUser.id]);
 await c.query("COMMIT");const token=signLiveKitToken({apiKey:env.LIVEKIT_API_KEY,apiSecret:env.LIVEKIT_API_SECRET,identity:req.liveUser.id,name:req.liveUser.full_name||req.liveUser.username,room:found.rows[0].room_name,role});
 return res.json({room:{id:found.rows[0].id,title:found.rows[0].title},token,liveKitUrl:env.LIVEKIT_URL,role});
 }catch{await c.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Could not join this live room."});}finally{c.release();}
});
router.get("/rooms/:id/participants",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid live room."});
 try{const m=await req.app.locals.db.query("SELECT role FROM live_room_members WHERE room_id=$1 AND user_id=$2 AND left_at IS NULL",[req.params.id,req.liveUser.id]);if(!m.rowCount)return res.status(403).json({error:"Join this room to view its participants."});
 const r=await req.app.locals.db.query("SELECT m.user_id,u.username,u.full_name,m.role,m.joined_at FROM live_room_members m JOIN users u ON u.id=m.user_id WHERE m.room_id=$1 AND m.left_at IS NULL ORDER BY CASE m.role WHEN 'host' THEN 0 WHEN 'speaker' THEN 1 ELSE 2 END,m.joined_at",[req.params.id]);res.set("Cache-Control","no-store").json({participants:r.rows,isHost:m.rows[0].role==="host"});
 }catch{res.status(503).json({error:"Participants could not be loaded."});}
});
router.patch("/rooms/:id/participants/:userId",limiter,async(req,res)=>{
 if(!uuid(req.params.id)||!uuid(req.params.userId)||!["speaker","listener"].includes(req.body?.role))return res.status(400).json({error:"Invalid participant or role."});
 const c=await req.app.locals.db.connect();try{await c.query("BEGIN");const room=await c.query("SELECT id FROM live_rooms WHERE id=$1 AND host_user_id=$2 AND status='live' FOR UPDATE",[req.params.id,req.liveUser.id]);
 if(!room.rowCount){await c.query("ROLLBACK");return res.status(403).json({error:"Only the live room host can manage speakers."});}
 const target=await c.query("SELECT role FROM live_room_members WHERE room_id=$1 AND user_id=$2 AND left_at IS NULL FOR UPDATE",[req.params.id,req.params.userId]);
 if(!target.rowCount||target.rows[0].role==="host"){await c.query("ROLLBACK");return res.status(404).json({error:"Active participant not found."});}
 if(req.body.role==="speaker"){const count=await c.query("SELECT COUNT(*)::int AS total FROM live_room_members WHERE room_id=$1 AND left_at IS NULL AND role IN('host','speaker')",[req.params.id]);if(count.rows[0].total>=8&&target.rows[0].role!=="speaker"){await c.query("ROLLBACK");return res.status(409).json({error:"A live room can have up to eight speakers, including its host."});}}
 await c.query("UPDATE live_room_members SET role=$3 WHERE room_id=$1 AND user_id=$2",[req.params.id,req.params.userId,req.body.role]);await c.query("COMMIT");return res.json({ok:true,role:req.body.role,reconnectRequired:true});
 }catch{await c.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Participant role could not be changed."});}finally{c.release();}
});
router.post("/rooms/:id/leave",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid live room."});
 try{const r=await req.app.locals.db.query("UPDATE live_room_members SET left_at=NOW() WHERE room_id=$1 AND user_id=$2 AND role<>'host' AND left_at IS NULL RETURNING user_id",[req.params.id,req.liveUser.id]);if(!r.rowCount)return res.status(409).json({error:"The host must end the room; other participants may leave normally."});return res.json({ok:true});}catch{return res.status(503).json({error:"Could not leave this room."});}
});
router.post("/rooms/:id/end",limiter,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid live room."});const env=req.app.locals.authEnv||process.env;
 try{const r=await req.app.locals.db.query("UPDATE live_rooms SET status='ended',ended_at=NOW() WHERE id=$1 AND host_user_id=$2 AND status='live' RETURNING room_name",[req.params.id,req.liveUser.id]);if(!r.rowCount)return res.status(403).json({error:"Only the host can end an active room."});
 await req.app.locals.db.query("UPDATE live_room_members SET left_at=NOW() WHERE room_id=$1 AND left_at IS NULL",[req.params.id]);const liveKitEnded=await deleteLiveKitRoom(env,r.rows[0].room_name);return res.json({ok:true,liveKitEnded});
 }catch{return res.status(503).json({error:"The room could not be ended."});}
});
module.exports={router,liveKitConfigured,roomName,signLiveKitToken,deleteLiveKitRoom};
