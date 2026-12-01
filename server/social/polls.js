"use strict";
const express=require("express"),crypto=require("node:crypto"),rateLimit=require("express-rate-limit");
const {hasActiveSession,accessTokenFromRequest}=require("../auth/session");
const router=express.Router();
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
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
 const db=req.app.locals.db;if(!db)return res.status(503).json({error:"Social polls are temporarily unavailable."});
 const p=tokenPayload(req);if(!p)return res.status(401).json({error:"Sign in to use polls and quizzes."});
 try{if(!await hasActiveSession(db,p,req))return res.status(401).json({error:"Your session has expired."});
 const u=await db.query("SELECT id FROM users WHERE id=$1 AND status='active'",[p.sub]);if(!u.rowCount)return res.status(401).json({error:"Your account is not active."});req.pollUserId=u.rows[0].id;next();
 }catch{return res.status(503).json({error:"Poll authentication is unavailable."});}
}
const createLimit=rateLimit({windowMs:60*60*1000,limit:5,standardHeaders:"draft-7",legacyHeaders:false,handler:(_q,s)=>s.status(429).json({error:"You have created enough polls for now. Try again later."})});
const voteLimit=rateLimit({windowMs:60*1000,limit:20,standardHeaders:"draft-7",legacyHeaders:false,handler:(_q,s)=>s.status(429).json({error:"You are voting too quickly. Please wait a moment."})});
router.use(auth);

async function loadPollRows(db,ids,viewer){
 if(!ids.length)return [];
 const polls=await db.query(
  "SELECT p.id,p.author_id,p.title,p.description,p.kind,p.allow_multiple,p.status,CASE WHEN p.status='closed' OR (p.ends_at IS NOT NULL AND p.ends_at<=NOW()) THEN 'closed' ELSE 'open' END AS effective_status,p.ends_at,p.created_at,u.username AS author_name,(SELECT COUNT(DISTINCT v.user_id)::int FROM social_poll_votes v WHERE v.poll_id=p.id) AS total_voters "+
  "FROM social_polls p JOIN users u ON u.id=p.author_id WHERE p.id=ANY($1::uuid[]) AND u.status='active' AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.author_id),'public')='public' OR p.author_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.author_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=$2)) ORDER BY p.created_at DESC",
  [ids,viewer]
 );
 const found=polls.rows.map(p=>p.id);if(!found.length)return [];
 const [opts,votes]=await Promise.all([
  db.query("SELECT o.id,o.poll_id,o.label,o.position,o.is_correct,COUNT(v.user_id)::int AS votes,COALESCE(BOOL_OR(v.user_id=$2),false) AS selected FROM social_poll_options o LEFT JOIN social_poll_votes v ON v.option_id=o.id AND v.poll_id=o.poll_id WHERE o.poll_id=ANY($1::uuid[]) GROUP BY o.id ORDER BY o.poll_id,o.position",[found,viewer]),
  db.query("SELECT poll_id,option_id FROM social_poll_votes WHERE poll_id=ANY($1::uuid[]) AND user_id=$2",[found,viewer])
 ]);
 const selected=new Map();for(const v of votes.rows){if(!selected.has(v.poll_id))selected.set(v.poll_id,[]);selected.get(v.poll_id).push(v.option_id);}
 const byPoll=new Map();for(const o of opts.rows){if(!byPoll.has(o.poll_id))byPoll.set(o.poll_id,[]);byPoll.get(o.poll_id).push(o);}
 return polls.rows.map(p=>{const userOptionIds=selected.get(p.id)||[],reveal=p.kind==="quiz"&&(userOptionIds.length>0||p.effective_status==="closed");return {...p,total_voters:Number(p.total_voters)||0,user_option_ids:userOptionIds,options:(byPoll.get(p.id)||[]).map(o=>({id:o.id,label:o.label,position:o.position,votes:Number(o.votes)||0,selected:Boolean(o.selected),is_correct:reveal?Boolean(o.is_correct):null}))};});
}
router.get("/",async(req,res)=>{
 try{const ids=await req.app.locals.db.query("SELECT p.id FROM social_polls p WHERE (p.status='open' OR p.created_at>NOW()-INTERVAL '30 days') AND EXISTS(SELECT 1 FROM users u WHERE u.id=p.author_id AND u.status='active') AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.author_id),'public')='public' OR p.author_id=$1 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=p.author_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=$1)) ORDER BY p.created_at DESC LIMIT 40",[req.pollUserId]);const polls=await loadPollRows(req.app.locals.db,ids.rows.map(x=>x.id),req.pollUserId);return res.set("Cache-Control","no-store").json({polls});}
 catch{return res.status(503).json({error:"Polls could not be loaded."});}
});
router.get("/:id",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid poll."});
 try{const rows=await loadPollRows(req.app.locals.db,[req.params.id],req.pollUserId);if(!rows.length)return res.status(404).json({error:"Poll not found."});return res.set("Cache-Control","no-store").json({poll:rows[0]});}
 catch{return res.status(503).json({error:"Poll could not be loaded."});}
});
router.post("/",createLimit,async(req,res)=>{
 const title=typeof req.body?.title==="string"?req.body.title.trim():"",description=typeof req.body?.description==="string"?req.body.description.trim():"";
 const kind=req.body?.kind==="quiz"?"quiz":"poll",options=Array.isArray(req.body?.options)?req.body.options.map(x=>typeof x==="string"?x.trim():""):[];
 const allowMultiple=kind==="poll"&&req.body?.allowMultiple===true,correctOption=Number(req.body?.correctOption);
 if(title.length<5||title.length>140||description.length>500||options.length<2||options.length>8||options.some(x=>x.length<1||x.length>80)||new Set(options.map(x=>x.toLocaleLowerCase())).size!==options.length){
  return res.status(400).json({error:"A title of 5–140 characters and 2–8 different options (1–80 characters each) are required. Description must be under 500 characters."});
 }
 if(kind==="quiz"&&(!Number.isInteger(correctOption)||correctOption<0||correctOption>=options.length))return res.status(400).json({error:"Choose exactly one correct answer for the quiz."});
 let endsAt=null;if(req.body?.endsAt){const parsed=new Date(req.body.endsAt);if(Number.isNaN(parsed.getTime())||parsed.getTime()<Date.now()+5*60*1000||parsed.getTime()>Date.now()+30*24*60*60*1000)return res.status(400).json({error:"The closing time must be at least five minutes and no more than 30 days from now."});endsAt=parsed.toISOString();}
 let client;try{client=await req.app.locals.db.connect();await client.query("BEGIN");const id=crypto.randomUUID();
  const p=await client.query("INSERT INTO social_polls(id,author_id,title,description,kind,allow_multiple,ends_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",[id,req.pollUserId,title,description,kind,allowMultiple,endsAt]);
  for(let i=0;i<options.length;i++)await client.query("INSERT INTO social_poll_options(id,poll_id,label,position,is_correct) VALUES($1,$2,$3,$4,$5)",[crypto.randomUUID(),p.rows[0].id,options[i],i,kind==="quiz"&&i===correctOption]);
  await client.query("COMMIT");const rows=await loadPollRows(req.app.locals.db,[id],req.pollUserId);return res.status(201).json({poll:rows[0]});
 }catch{if(client)await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Your poll or quiz could not be created."});}finally{client?.release();}
});
router.post("/:id/vote",voteLimit,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid poll."});
 const raw=Array.isArray(req.body?.optionIds)?req.body.optionIds:[req.body?.optionId],optionIds=[...new Set(raw.filter(uuid))];
 if(!optionIds.length||optionIds.length>8||optionIds.length!==raw.length)return res.status(400).json({error:"Select one or more valid answers."});
 const client=await req.app.locals.db.connect();
 try{await client.query("BEGIN");const p=await client.query("SELECT id,author_id,kind,allow_multiple,status,ends_at FROM social_polls WHERE id=$1 FOR UPDATE",[req.params.id]);
  if(!p.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Poll not found."});}
  const poll=p.rows[0];if(poll.status!=="open"||(poll.ends_at&&new Date(poll.ends_at).getTime()<=Date.now())){await client.query("ROLLBACK");return res.status(409).json({error:"Voting is closed."});}
  const blocked=await client.query("SELECT 1 FROM social_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1",[req.pollUserId,poll.author_id]);
  if(blocked.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Poll not found."});}
  if((poll.kind==="quiz"||!poll.allow_multiple)&&optionIds.length!==1){await client.query("ROLLBACK");return res.status(400).json({error:"Choose exactly one answer."});}
  const valid=await client.query("SELECT id FROM social_poll_options WHERE poll_id=$1 AND id=ANY($2::uuid[])",[poll.id,optionIds]);
  if(valid.rowCount!==optionIds.length){await client.query("ROLLBACK");return res.status(400).json({error:"One or more selected options do not belong to this poll."});}
  const previous=await client.query("SELECT option_id FROM social_poll_votes WHERE poll_id=$1 AND user_id=$2",[poll.id,req.pollUserId]);
  if((poll.kind==="quiz"||!poll.allow_multiple)&&previous.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"You have already voted in this poll."});}
  let added=0;for(const optionId of optionIds){const ins=await client.query("INSERT INTO social_poll_votes(poll_id,option_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING option_id",[poll.id,optionId,req.pollUserId]);added+=ins.rowCount;}
  if(!added){await client.query("ROLLBACK");return res.status(409).json({error:"You have already selected those answers."});}
  await client.query("COMMIT");const rows=await loadPollRows(req.app.locals.db,[poll.id],req.pollUserId);return res.json({poll:rows[0]});
 }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Your vote could not be saved."});}finally{client.release();}
});
router.post("/:id/close",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid poll."});
 try{const r=await req.app.locals.db.query("UPDATE social_polls SET status='closed',closed_at=NOW() WHERE id=$1 AND author_id=$2 AND status='open' RETURNING id",[req.params.id,req.pollUserId]);if(!r.rowCount)return res.status(404).json({error:"Active poll not found or you are not its owner."});const rows=await loadPollRows(req.app.locals.db,[req.params.id],req.pollUserId);return res.json({poll:rows[0]});}
 catch{return res.status(503).json({error:"The poll could not be closed."});}
});
module.exports=router;
