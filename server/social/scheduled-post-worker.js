"use strict";
async function publishDueScheduledPosts(db,limit=10){
 const c=await db.connect();let published=0;
 try{
  await c.query("BEGIN");
  const due=await c.query("SELECT s.id,s.user_id,s.body,s.media,s.visibility FROM social_scheduled_posts s JOIN users u ON u.id=s.user_id WHERE s.status='scheduled' AND s.scheduled_for<=NOW() AND u.status='active' ORDER BY s.scheduled_for ASC FOR UPDATE OF s SKIP LOCKED LIMIT $1",[limit]);
  for(const s of due.rows){
   const media=Array.isArray(s.media)?s.media:[];
   let valid=true;
   for(const item of media){const owned=await c.query("SELECT 1 FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[s.user_id,item.publicId,item.url,item.type]);if(!owned.rowCount){valid=false;break;}}
   if(!valid){await c.query("UPDATE social_scheduled_posts SET status='cancelled',updated_at=NOW() WHERE id=$1",[s.id]);continue;}
   const post=await c.query("INSERT INTO social_posts(user_id,body,media,visibility,status) VALUES($1,$2,$3::jsonb,$4,'published') RETURNING id",[s.user_id,s.body,JSON.stringify(media),s.visibility]);
   await c.query("UPDATE social_scheduled_posts SET status='published',post_id=$2,published_at=NOW(),updated_at=NOW() WHERE id=$1",[s.id,post.rows[0].id]);
   published++;
  }
  await c.query("COMMIT");return published;
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e;}finally{c.release();}
}
function startScheduledPostWorker(db,{intervalMs=15000,logger=console}={}){
 if(!db||global.__ethioScheduledPostWorker)return global.__ethioScheduledPostWorker||null;
 let running=false;
 const tick=async()=>{if(running)return;running=true;try{const n=await publishDueScheduledPosts(db);if(n)logger.info?.("Published scheduled Social posts:",n);}catch(e){logger.error?.("Scheduled Social post worker failed:",e?.message||"database error");}finally{running=false;}};
 const timer=setInterval(tick,intervalMs);timer.unref?.();global.__ethioScheduledPostWorker={timer,tick};void tick();return global.__ethioScheduledPostWorker;
}
module.exports={publishDueScheduledPosts,startScheduledPostWorker};
