const express = require("express");
const crypto = require("node:crypto");
const rateLimit = require("express-rate-limit");
const { hasActiveSession, accessTokenFromRequest } = require("../auth/session");
const router = express.Router();

function payload(req) {
  const env=req.app.locals.authEnv||process.env;
  const token=accessTokenFromRequest(req);
  if(!token || !env.ACCESS_TOKEN_SECRET) return null;
  const p=token.split(".");
  if(p.length!==3) return null;
  try {
    const expected=crypto.createHmac("sha256",env.ACCESS_TOKEN_SECRET).update(p[0]+"."+p[1]).digest();
    const actual=Buffer.from(p[2],"base64url");
    if(actual.length!==expected.length || !crypto.timingSafeEqual(actual,expected)) return null;
    const data=JSON.parse(Buffer.from(p[1],"base64url").toString("utf8"));
    return data.sub && Number.isInteger(data.exp) && data.exp>Math.floor(Date.now()/1000) ? data : null;
  } catch { return null; }
}
async function optionalAuth(req,res,next) {
  const p=payload(req); req.socialUserId=null;
  if(!p) return next();
  try {
    if (!await hasActiveSession(req.app.locals.db, p, req)) { req.socialUserId=null; return next(); }
    const r=await req.app.locals.db.query("SELECT id FROM users WHERE id=$1 AND status='active'",[p.sub]);
    req.socialUserId=r.rows[0]?.id||null; return next();
  } catch { return res.status(503).json({error:"Social service is temporarily unavailable."}); }
}
async function requireAuth(req,res,next) {
  if(!req.socialUserId) return res.status(401).json({error:"Sign in to use this feature."});
  next();
}
const uuid=v=>typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const actionLimiter=(limit,windowMs,message)=>rateLimit({windowMs,limit,standardHeaders:"draft-7",legacyHeaders:false,handler:(_req,res)=>res.status(429).json({error:message})});
const postCreateLimit=actionLimiter(5,60*60*1000,"You have reached the post limit. Please try again later.");
const commentCreateLimit=actionLimiter(15,60*1000,"You are commenting too quickly. Please wait a moment.");
const reportCreateLimit=actionLimiter(5,15*60*1000,"You have reached the report limit. Please try again later.");
const storyCreateLimit=actionLimiter(4,60*60*1000,"You have reached the story limit. Please try again later.");
const messageCreateLimit=actionLimiter(20,60*1000,"You are sending messages too quickly. Please wait a moment.");
const interactionLimit=actionLimiter(60,60*1000,"You are doing that too quickly. Please wait a moment.");
async function notifyMentions(db,body,actorId,postId,commentId=null){
  const handles=[...new Set([...String(body||"").matchAll(/(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,30})/g)].map(x=>x[1].toLowerCase()))].slice(0,10);
  if(!handles.length)return;
  try { await db.query(
    `INSERT INTO notifications(user_id,title,body,kind,data)
     SELECT DISTINCT recipient.id,'You were mentioned',actor.full_name||actor.username||'A member',
       'social_mention',
       jsonb_build_object('postId',p.id,'commentId',$5::uuid,'actorId',actor.id)
     FROM users recipient
     JOIN social_posts p ON p.id=$3 AND p.status='published'
     JOIN users actor ON actor.id=$2
     WHERE recipient.status='active' AND recipient.id<>actor.id
       AND lower(recipient.username)=ANY($1::text[])
       AND (p.visibility='public' OR p.user_id=recipient.id OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=recipient.id AND f.following_id=p.user_id))
       AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=recipient.id OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=recipient.id AND pf.following_id=p.user_id))
       AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=recipient.id AND b.blocked_id=actor.id) OR (b.blocker_id=actor.id AND b.blocked_id=recipient.id))
       AND ($5::uuid IS NULL OR EXISTS(SELECT 1 FROM social_comments c WHERE c.id=$5 AND c.post_id=p.id AND c.status='published'))`,
    [handles,actorId,postId,commentId]
  ); } catch { /* Do not fail a published post/comment if a notification cannot be queued. */ }
}
const safeMedia = media => Array.isArray(media) && media.length<=4 && media.every(x=>x && typeof x.publicId==="string" && x.publicId.length<=255 && typeof x.url==="string" && x.url.startsWith("https://res.cloudinary.com/") && x.url.includes("/upload/") && ["image","video"].includes(x.type));
router.use(async(req,res,next)=>{
  if(!req.app.locals.db) return res.status(503).json({error:"Social service is temporarily unavailable."});
  next();
});
router.use(optionalAuth);

// Social is a public-content and community space. All private/group messaging
// and call flows belong to the separate Ethio Chat service.
router.use(["/conversations", "/calls", "/groups/:id/messages"], (req, res) => {
  return res.status(410).set("Cache-Control", "no-store").json({
    error: "Messaging and calls belong in Ethio Chat and are not available in Ethio Social.",
    service: "ethio-chat"
  });
});


router.get("/profile/me",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query("SELECT u.id,u.username,u.full_name,u.ethio_id,p.bio,p.avatar_url,p.city,p.region,p.country,COALESCE(p.profile_visibility,'public') AS profile_visibility,(SELECT COUNT(*)::int FROM social_follows WHERE following_id=u.id) AS followers,(SELECT COUNT(*)::int FROM social_follows WHERE follower_id=u.id) AS following,(SELECT COUNT(*)::int FROM social_posts WHERE user_id=u.id AND status='published') AS posts FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=$1",[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({profile:r.rows[0]||null});
 }catch{return res.status(503).json({error:"Profile unavailable."});}
});
router.get("/users/search",async(req,res)=>{
 const q=String(req.query.q||"").trim().slice(0,50);
 if(q.length<2)return res.json({users:[]});
 try{
  const r=await req.app.locals.db.query("SELECT u.id,u.username,u.full_name,p.avatar_url,(SELECT COUNT(*)::int FROM social_follows f WHERE f.following_id=u.id) AS followers,CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=u.id) END AS following FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.status='active' AND (u.username ILIKE $1 OR u.full_name ILIKE $1) AND ($2::uuid IS NULL OR u.id<>$2) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2))) ORDER BY u.full_name LIMIT 20",["%"+q+"%",req.socialUserId]);
  return res.set("Cache-Control","no-store").json({users:r.rows});
 }catch{return res.status(503).json({error:"Search unavailable."});}
});
router.get("/users/:id/profile",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid account."});
 try{
  const r=await req.app.locals.db.query("SELECT u.id,u.username,u.full_name,p.bio,p.avatar_url,p.city,p.region,p.country,COALESCE(p.profile_visibility,'public') AS profile_visibility,(SELECT COUNT(*)::int FROM social_follows WHERE following_id=u.id) AS followers,(SELECT COUNT(*)::int FROM social_follows WHERE follower_id=u.id) AS following,(SELECT COUNT(*)::int FROM social_posts WHERE user_id=u.id AND status='published') AS posts,CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_follows WHERE follower_id=$2 AND following_id=u.id) END AS is_following FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.status='active' AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks WHERE (blocker_id=$2 AND blocked_id=u.id) OR (blocker_id=u.id AND blocked_id=$2))) AND (COALESCE(p.profile_visibility,'public')='public' OR u.id=$2 OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$2 AND pf.following_id=u.id))",[req.params.id,req.socialUserId]);
  if(!r.rowCount)return res.status(404).json({error:"Profile not found."});
  const posts=await req.app.locals.db.query(
   `SELECT p.id,p.body,p.media,p.visibility,p.created_at,u.id AS author_id,u.username,u.full_name,up.avatar_url,
    (SELECT COUNT(*)::int FROM social_likes l WHERE l.post_id=p.id) AS like_count,
    (SELECT COUNT(*)::int FROM social_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count,
       (SELECT COUNT(*)::int FROM social_post_views v WHERE v.post_id=p.id) AS video_view_count,
       COALESCE((SELECT show_video_views FROM user_profiles WHERE user_id=p.user_id),TRUE) AS show_video_views,
    CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$2) END AS liked,
        CASE WHEN $2::uuid IS NULL THEN NULL ELSE (SELECT l.reaction FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$2) END AS my_reaction,
    CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_bookmarks b WHERE b.post_id=p.id AND b.user_id=$2) END AS bookmarked
    FROM social_posts p JOIN users u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
    WHERE p.user_id=$1 AND p.status='published'
    AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$2 AND pf.following_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM social_blocks bl WHERE (bl.blocker_id=$2 AND bl.blocked_id=p.user_id) OR (bl.blocker_id=p.user_id AND bl.blocked_id=$2))
    ORDER BY p.created_at DESC LIMIT 30`,
   [req.params.id,req.socialUserId]
  );
  return res.set("Cache-Control","no-store").json({profile:r.rows[0],posts:posts.rows});
 }catch{return res.status(503).json({error:"Profile unavailable."});}
});

const postSearchLimit=actionLimiter(20,60*1000,"You are searching too quickly. Please wait a moment.");
router.get("/posts/search",postSearchLimit,async(req,res)=>{
  const term=String(req.query.q||"").trim().slice(0,80);
  if(term.length<2)return res.json({posts:[]});
  try{
    const q=await req.app.locals.db.query(
      `SELECT p.id,p.body,p.media,p.visibility,p.created_at,u.id AS author_id,u.username,u.full_name,up.avatar_url,
       (SELECT COUNT(*)::int FROM social_likes l WHERE l.post_id=p.id) AS like_count,
       (SELECT COUNT(*)::int FROM social_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count,
       (SELECT COUNT(*)::int FROM social_post_views v WHERE v.post_id=p.id) AS video_view_count,
       COALESCE((SELECT show_video_views FROM user_profiles WHERE user_id=p.user_id),TRUE) AS show_video_views,
       CASE WHEN $1::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$1) END AS liked,
       CASE WHEN $1::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_bookmarks b WHERE b.post_id=p.id AND b.user_id=$1) END AS bookmarked
       FROM social_posts p JOIN users u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
       WHERE p.status='published' AND p.body ILIKE $2
       AND (p.user_id=$1 OR p.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=p.user_id))
       AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$1 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$1 AND pv.following_id=p.user_id))
       AND ($1::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$1)))
       ORDER BY p.created_at DESC LIMIT 30`,
      [req.socialUserId,"%"+term+"%"]
    );
    return res.set("Cache-Control","no-store").json({posts:q.rows});
  }catch{return res.status(503).json({error:"Post search is temporarily unavailable."});}
});
router.get("/trending/hashtags",async(req,res)=>{
  const days=Math.min(30,Math.max(1,Number.parseInt(req.query.days,10)||7));
  const limit=Math.min(15,Math.max(5,Number.parseInt(req.query.limit,10)||10));
  try{
    const result=await req.app.locals.db.query(
      `SELECT lower(matches.parts) AS tag,COUNT(DISTINCT p.id)::int AS post_count,
       MAX(p.created_at) AS latest_post_at
       FROM social_posts p
       JOIN users u ON u.id=p.user_id
       LEFT JOIN user_profiles up ON up.user_id=u.id
       CROSS JOIN LATERAL regexp_matches(p.body,'#([[:alnum:]_]{2,30})','g') AS matches(parts)
       WHERE p.status='published' AND p.visibility='public'
       AND COALESCE(up.profile_visibility,'public')='public'
       AND p.created_at >= NOW() - ($1::int * INTERVAL '1 day')
       AND ($2::uuid IS NULL OR NOT EXISTS(
         SELECT 1 FROM social_blocks b
         WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id)
            OR (b.blocker_id=p.user_id AND b.blocked_id=$2)
       ))
       GROUP BY lower(matches.parts)
       ORDER BY COUNT(DISTINCT p.id) DESC,MAX(p.created_at) DESC
       LIMIT $3`,
      [days,req.socialUserId,limit]
    );
    return res.set("Cache-Control","no-store").json({hashtags:result.rows,periodDays:days});
  }catch{return res.status(503).json({error:"Trending hashtags are temporarily unavailable."});}
});

router.get("/feed",async(req,res)=>{
  const limit=Math.min(30,Math.max(1,Number.parseInt(req.query.limit,10)||15));
  const cursor=typeof req.query.before==="string" && uuid(req.query.before)?req.query.before:null;
  try{
    const feed=req.query.feed==="following"?"following":"all";
    const type=["video","photo","text"].includes(req.query.type)?req.query.type:"all";
    const values=[req.socialUserId,limit,feed,type];let cursorSql="";
    if(cursor){
      values.push(cursor);
      cursorSql=feed==="following"
        ?" AND (created_at,id) < (SELECT created_at,id FROM ranked_posts WHERE id=$5)"
        :" AND (feed_score,created_at,id) < (SELECT feed_score,created_at,id FROM ranked_posts WHERE id=$5)";
    }
    const q=await req.app.locals.db.query(
      `WITH feed_posts AS (
       SELECT p.id,p.body,p.media,p.visibility,p.created_at,u.id AS author_id,u.username,u.full_name,up.avatar_url,
        (SELECT COUNT(*)::int FROM social_likes l WHERE l.post_id=p.id) AS like_count,
        (SELECT COUNT(*)::int FROM social_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count,
        (SELECT COUNT(*)::int FROM social_post_views v WHERE v.post_id=p.id) AS video_view_count,
        (SELECT COUNT(*)::int FROM social_post_impressions i WHERE i.post_id=p.id) AS impression_count,
        (SELECT COUNT(DISTINCT i.user_id)::int FROM social_post_impressions i WHERE i.post_id=p.id) AS reach_count,
        (SELECT COUNT(*)::int FROM social_post_shares sh WHERE sh.post_id=p.id) AS share_count,
        (SELECT COUNT(*)::int FROM social_bookmarks bm WHERE bm.post_id=p.id) AS bookmark_count,
        COALESCE((SELECT show_video_views FROM user_profiles WHERE user_id=p.user_id),TRUE) AS show_video_views,
        CASE WHEN $1::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$1) END AS liked,
        CASE WHEN $1::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_bookmarks b WHERE b.post_id=p.id AND b.user_id=$1) END AS bookmarked
       FROM social_posts p JOIN users u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
       WHERE p.status='published' AND (p.user_id=$1 OR p.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=p.user_id))
       AND ($3::text <> 'following' OR EXISTS(SELECT 1 FROM social_follows ff WHERE ff.follower_id=$1 AND ff.following_id=p.user_id))
       AND ($4::text='all' OR ($4::text='video' AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(p.media,'[]'::jsonb)) m WHERE m->>'type'='video')) OR ($4::text='photo' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(p.media,'[]'::jsonb)) m WHERE m->>'type'='video') AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(p.media,'[]'::jsonb)) m WHERE m->>'type'='image')) OR ($4::text='text' AND jsonb_array_length(COALESCE(p.media,'[]'::jsonb))=0))
       AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$1 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$1 AND pv.following_id=p.user_id))
       AND ($1::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$1)))
      ), ranked_posts AS (
       SELECT feed_posts.*,
        (CASE WHEN author_id=$1 THEN 3.0
          WHEN EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=feed_posts.author_id) THEN 8.0
          ELSE 0.0 END
         + GREATEST(0.0,72.0-EXTRACT(EPOCH FROM (NOW()-created_at))/3600.0)/12.0
         + LN(1.0+like_count)*1.5
         + LN(1.0+comment_count)*2.0
         + LN(1.0+share_count)*2.5
         + LN(1.0+bookmark_count)*1.2
        ) AS feed_score
       FROM feed_posts
      )
      SELECT id,body,media,visibility,created_at,author_id,username,full_name,avatar_url,
       like_count,comment_count,video_view_count,impression_count,reach_count,share_count,bookmark_count,
       show_video_views,liked,bookmarked
      FROM ranked_posts
      WHERE TRUE ${cursorSql}
      ORDER BY CASE WHEN $3::text='following' THEN 0.0 ELSE feed_score END DESC,created_at DESC,id DESC
      LIMIT $2`,values);
    return res.set("Cache-Control","no-store").json({posts:q.rows});
  }catch{return res.status(503).json({error:"The feed is temporarily unavailable."});}
});

router.get("/posts/:id",async(req,res)=>{
  if(!uuid(req.params.id))return res.status(400).json({error:"Invalid post."});
  try{
    const q=await req.app.locals.db.query(
      `SELECT p.id,p.body,p.media,p.visibility,p.created_at,u.id AS author_id,u.username,u.full_name,up.avatar_url,
       (SELECT COUNT(*)::int FROM social_likes l WHERE l.post_id=p.id) AS like_count,
       (SELECT COUNT(*)::int FROM social_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count,
       (SELECT COUNT(*)::int FROM social_post_views v WHERE v.post_id=p.id) AS video_view_count,
       COALESCE((SELECT show_video_views FROM user_profiles WHERE user_id=p.user_id),TRUE) AS show_video_views,
       CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$2) END AS liked,
        CASE WHEN $2::uuid IS NULL THEN NULL ELSE (SELECT l.reaction FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$2) END AS my_reaction,
       CASE WHEN $2::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_bookmarks b WHERE b.post_id=p.id AND b.user_id=$2) END AS bookmarked
       FROM social_posts p JOIN users u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
       WHERE p.id=$1 AND p.status='published'
       AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
       AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$2 AND pf.following_id=p.user_id))
       AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2)))`,
      [req.params.id,req.socialUserId]
    );
    if(!q.rowCount)return res.status(404).json({error:"Post not found or not available to you."});
    return res.set("Cache-Control","no-store").json({post:q.rows[0]});
  }catch{return res.status(503).json({error:"Post is temporarily unavailable."});}
});
router.post("/posts",postCreateLimit,requireAuth,async(req,res)=>{
  const b=req.body||{}, body=typeof b.body==="string"?b.body.trim():"", media=b.media===undefined?[]:b.media;
  if(body.length>2000 || (!body && !media.length) || !safeMedia(media) || !["public","followers"].includes(b.visibility||"public"))
    return res.status(400).json({error:"Check your post text and attachments."});
  try{
    // Only attach Cloudinary assets that this signed-in account previously registered.
    for (const item of media) {
      const owned = await req.app.locals.db.query(
        "SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",
        [req.socialUserId,item.publicId,item.url,item.type]
      );
      if (!owned.rowCount) return res.status(403).json({error:"One or more attachments do not belong to this account."});
    }
    const r=await req.app.locals.db.query("INSERT INTO social_posts(user_id,body,media,visibility) VALUES($1,$2,$3::jsonb,$4) RETURNING id,body,media,visibility,created_at",
      [req.socialUserId,body,JSON.stringify(media),b.visibility||"public"]);
    await notifyMentions(req.app.locals.db,body,req.socialUserId,r.rows[0].id);
    return res.status(201).json({post:r.rows[0]});
  }catch{return res.status(503).json({error:"Your post could not be published."});}
});
router.patch("/posts/:id",requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)) return res.status(400).json({error:"Invalid post."});
  const body=typeof req.body?.body==="string"?req.body.body.trim():null;
  const visibility=req.body?.visibility;
  if(body===null || body.length>2000 || (visibility!==undefined && !["public","followers"].includes(visibility)))
    return res.status(400).json({error:"Check your post text and visibility."});
  try{
    const updated=await req.app.locals.db.query(
      "UPDATE social_posts SET body=$3,visibility=COALESCE($4,visibility),updated_at=NOW() WHERE id=$1 AND user_id=$2 AND status='published' RETURNING id,body,visibility,updated_at",
      [req.params.id,req.socialUserId,body,visibility??null]
    );
    return updated.rowCount?res.json({post:updated.rows[0]}):res.status(404).json({error:"Post not found."});
  }catch{return res.status(503).json({error:"Post could not be updated."});}
});
router.delete("/posts/:id",requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)) return res.status(400).json({error:"Invalid post."});
  try{
    const r=await req.app.locals.db.query("UPDATE social_posts SET status='removed',updated_at=NOW() WHERE id=$1 AND user_id=$2 AND status='published' RETURNING id",[req.params.id,req.socialUserId]);
    return r.rowCount?res.json({ok:true}):res.status(404).json({error:"Post not found."});
  }catch{return res.status(503).json({error:"Post could not be removed."});}
});
router.get("/post-drafts",requireAuth,async(req,res)=>{
 try{const r=await req.app.locals.db.query("SELECT id,body,media,visibility,created_at,updated_at FROM social_post_drafts WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 100",[req.socialUserId]);return res.set("Cache-Control","no-store").json({drafts:r.rows});}
 catch{return res.status(503).json({error:"Drafts are temporarily unavailable."});}
});
router.post("/post-drafts",requireAuth,async(req,res)=>{
 const b=req.body||{},body=typeof b.body==="string"?b.body.trim():"",media=b.media===undefined?[]:b.media,visibility=b.visibility||"public";
 if(body.length>2000||!Array.isArray(media)||media.length>4||(!body&&!media.length)||!safeMedia(media)||!["public","followers"].includes(visibility))return res.status(400).json({error:"Check your draft text, attachments and audience."});
 try{
  for(const item of media){const owned=await req.app.locals.db.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,item.publicId,item.url,item.type]);if(!owned.rowCount)return res.status(403).json({error:"One or more attachments do not belong to this account."});}
  const r=await req.app.locals.db.query("INSERT INTO social_post_drafts(user_id,body,media,visibility) VALUES($1,$2,$3::jsonb,$4) RETURNING id,body,media,visibility,created_at,updated_at",[req.socialUserId,body,JSON.stringify(media),visibility]);
  return res.status(201).json({draft:r.rows[0]});
 }catch{return res.status(503).json({error:"Draft could not be saved."});}
});
router.patch("/post-drafts/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid draft."});
 const b=req.body||{},body=typeof b.body==="string"?b.body.trim():null,media=b.media===undefined?null:b.media,visibility=b.visibility;
 if(body===null||body.length>2000||(media!==null&&(!Array.isArray(media)||media.length>4||!safeMedia(media)))||(visibility!==undefined&&!["public","followers"].includes(visibility)))return res.status(400).json({error:"Check your draft text, attachments and audience."});
 try{
  if(media!==null)for(const item of media){const owned=await req.app.locals.db.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,item.publicId,item.url,item.type]);if(!owned.rowCount)return res.status(403).json({error:"One or more attachments do not belong to this account."});}
  const r=await req.app.locals.db.query("UPDATE social_post_drafts SET body=$3,media=COALESCE($4::jsonb,media),visibility=COALESCE($5,visibility),updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id,body,media,visibility,updated_at",[req.params.id,req.socialUserId,body,media===null?null:JSON.stringify(media),visibility??null]);
  return r.rowCount?res.json({draft:r.rows[0]}):res.status(404).json({error:"Draft not found."});
 }catch{return res.status(503).json({error:"Draft could not be updated."});}
});
router.delete("/post-drafts/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid draft."});
 try{const r=await req.app.locals.db.query("DELETE FROM social_post_drafts WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.socialUserId]);return r.rowCount?res.json({ok:true}):res.status(404).json({error:"Draft not found."});}
 catch{return res.status(503).json({error:"Draft could not be deleted."});}
});
router.post("/posts/:id/reaction",interactionLimit,requireAuth,async(req,res)=>{
 const reaction=req.body?.reaction;
 if(!uuid(req.params.id)||!["like","love","care","haha","wow","sad","angry"].includes(reaction))return res.status(400).json({error:"Choose a valid reaction."});
 try{
  const allowed=await req.app.locals.db.query("SELECT p.id,p.user_id FROM social_posts p WHERE p.id=$1 AND p.status='published' AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Post not found."});
  const saved=await req.app.locals.db.query("INSERT INTO social_likes(post_id,user_id,reaction) VALUES($1,$2,$3) ON CONFLICT(post_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction RETURNING reaction",[req.params.id,req.socialUserId,reaction]);
  if(allowed.rows[0].user_id!==req.socialUserId)req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT $1,'New reaction','Someone reacted to your post.','social_like',jsonb_build_object('postId',$2,'actorId',$3) WHERE COALESCE((SELECT likes FROM social_notification_preferences WHERE user_id=$1),TRUE)",[allowed.rows[0].user_id,req.params.id,req.socialUserId]).catch(()=>{});
  return res.json({reaction:saved.rows[0].reaction,liked:true});
 }catch(err){console.error("social_post_reaction_failed",{code:err.code||null});return res.status(503).json({error:"Reaction could not be saved."});}
});
router.post("/posts/:id/like",interactionLimit,requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)) return res.status(400).json({error:"Invalid post."});
  try{
    const c=await req.app.locals.db.connect(); await c.query("BEGIN");
    const exists=await c.query("SELECT p.id FROM social_posts p WHERE p.id=$1 AND p.status='published' AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$2 AND pv.following_id=p.user_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
    if(!exists.rowCount){await c.query("ROLLBACK");return res.status(404).json({error:"Post not found."});}
    const prior=await c.query("DELETE FROM social_likes WHERE post_id=$1 AND user_id=$2 RETURNING post_id",[req.params.id,req.socialUserId]);
    const liked=!prior.rowCount;
    if(liked) await c.query("INSERT INTO social_likes(post_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.params.id,req.socialUserId]);
    if(liked) await c.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT p.user_id,'New like',u.full_name||' liked your post.','social_like',jsonb_build_object('postId',p.id,'actorId',u.id) FROM social_posts p JOIN users u ON u.id=$2 WHERE p.id=$1 AND p.user_id<>$2 AND COALESCE((SELECT likes FROM social_notification_preferences WHERE user_id=p.user_id),TRUE)",[req.params.id,req.socialUserId]);
    await c.query("COMMIT"); return res.json({liked});
  }catch{return res.status(503).json({error:"Like could not be updated."});}
});
router.get("/posts/:id/comments",async(req,res)=>{
  if(!uuid(req.params.id)) return res.status(400).json({error:"Invalid post."});
  try{
    const r=await req.app.locals.db.query("SELECT c.id,c.user_id AS author_id,c.body,c.created_at,u.username,u.full_name,up.avatar_url FROM social_comments c JOIN social_posts p ON p.id=c.post_id JOIN users u ON u.id=c.user_id LEFT JOIN user_profiles up ON up.user_id=u.id WHERE c.post_id=$1 AND c.status='published' AND p.status='published' AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$2 AND pv.following_id=p.user_id)) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=c.user_id) OR (b.blocker_id=c.user_id AND b.blocked_id=$2))) ORDER BY c.created_at ASC LIMIT 100",[req.params.id,req.socialUserId]);
    return res.set("Cache-Control","no-store").json({comments:r.rows});
  }catch{return res.status(503).json({error:"Comments are temporarily unavailable."});}
});
router.post("/posts/:id/comments",commentCreateLimit,requireAuth,async(req,res)=>{
  const body=typeof req.body?.body==="string"?req.body.body.trim():"";
  if(!uuid(req.params.id)||!body||body.length>1000) return res.status(400).json({error:"Write a comment of up to 1,000 characters."});
  try{
    const r=await req.app.locals.db.query("INSERT INTO social_comments(post_id,user_id,body) SELECT p.id,$2,$3 FROM social_posts p WHERE p.id=$1 AND p.status='published' AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$2 AND pv.following_id=p.user_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2)) RETURNING id,body,created_at",[req.params.id,req.socialUserId,body]);
    if(!r.rowCount)return res.status(404).json({error:"Post not found."});
    await req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT p.user_id,'New comment',u.full_name||' commented on your post.','social_comment',jsonb_build_object('postId',p.id,'commentId',$3,'actorId',u.id) FROM social_posts p JOIN users u ON u.id=$2 WHERE p.id=$1 AND p.user_id<>$2 AND COALESCE((SELECT comments FROM social_notification_preferences WHERE user_id=p.user_id),TRUE)",[req.params.id,req.socialUserId,r.rows[0].id]);
    await notifyMentions(req.app.locals.db,body,req.socialUserId,req.params.id,r.rows[0].id);
    return res.status(201).json({comment:r.rows[0]});
  }catch{return res.status(503).json({error:"Comment could not be added."});}
});
router.delete("/posts/:postId/comments/:commentId",requireAuth,async(req,res)=>{
  if(!uuid(req.params.postId)||!uuid(req.params.commentId)) return res.status(400).json({error:"Invalid comment."});
  try{
    const removed=await req.app.locals.db.query(
      "DELETE FROM social_comments c USING social_posts p WHERE c.id=$1 AND c.post_id=$2 AND c.user_id=$3 AND p.id=c.post_id RETURNING c.id",
      [req.params.commentId,req.params.postId,req.socialUserId]
    );
    return removed.rowCount?res.json({ok:true}):res.status(404).json({error:"Your comment was not found."});
  }catch{return res.status(503).json({error:"Comment could not be removed."});}
});
router.get("/bookmarks",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT p.id,p.body,p.media,p.visibility,p.created_at,u.id AS author_id,u.username,u.full_name,up.avatar_url,
    (SELECT COUNT(*)::int FROM social_likes l WHERE l.post_id=p.id) AS like_count,
    (SELECT COUNT(*)::int FROM social_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count,
       (SELECT COUNT(*)::int FROM social_post_views v WHERE v.post_id=p.id) AS video_view_count,
       COALESCE((SELECT show_video_views FROM user_profiles WHERE user_id=p.user_id),TRUE) AS show_video_views,
    EXISTS(SELECT 1 FROM social_likes l WHERE l.post_id=p.id AND l.user_id=$1) AS liked,
    true AS bookmarked
    FROM social_bookmarks b JOIN social_posts p ON p.id=b.post_id JOIN users u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
    WHERE b.user_id=$1 AND p.status='published'
    AND (p.visibility='public' OR p.user_id=$1 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=p.user_id))
    AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$1 OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$1 AND pf.following_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM social_blocks bl WHERE (bl.blocker_id=$1 AND bl.blocked_id=p.user_id) OR (bl.blocker_id=p.user_id AND bl.blocked_id=$1))
    ORDER BY b.created_at DESC LIMIT 100`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({posts:r.rows});
 }catch{return res.status(503).json({error:"Saved posts are temporarily unavailable."});}
});
router.post("/posts/:id/bookmark",interactionLimit,requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)) return res.status(400).json({error:"Invalid post."});
  const client=await req.app.locals.db.connect();
  try{
    await client.query("BEGIN");
    const visible=await client.query("SELECT p.id FROM social_posts p WHERE p.id=$1 AND p.status='published' AND (p.visibility='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id)) AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=p.user_id),'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows pv WHERE pv.follower_id=$2 AND pv.following_id=p.user_id)) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2)) FOR UPDATE",[req.params.id,req.socialUserId]);
    if(!visible.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Post not found."});}
    const prior=await client.query("DELETE FROM social_bookmarks WHERE post_id=$1 AND user_id=$2 RETURNING post_id",[req.params.id,req.socialUserId]);
    const saved=!prior.rowCount;
    if(saved) await client.query("INSERT INTO social_bookmarks(user_id,post_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.socialUserId,req.params.id]);
    await client.query("COMMIT");
    return res.json({bookmarked:saved});
  }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Bookmark could not be updated."});}
  finally{client.release();}
});
router.post("/users/:id/follow",interactionLimit,requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)||req.params.id===req.socialUserId) return res.status(400).json({error:"Invalid account."});
  try{
    const target=await req.app.locals.db.query("SELECT id FROM users WHERE id=$1 AND status='active'",[req.params.id]);
    if(!target.rowCount)return res.status(404).json({error:"Account not found."});
    const blocked=await req.app.locals.db.query("SELECT 1 FROM social_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1",[req.socialUserId,req.params.id]);
    if(blocked.rowCount)return res.status(403).json({error:"Following is unavailable for this account."});
    const prior=await req.app.locals.db.query("DELETE FROM social_follows WHERE follower_id=$1 AND following_id=$2 RETURNING following_id",[req.socialUserId,req.params.id]);
    const following=!prior.rowCount;
    if(following) await req.app.locals.db.query("INSERT INTO social_follows(follower_id,following_id) SELECT $1,$2 WHERE EXISTS(SELECT 1 FROM users WHERE id=$2 AND status='active') ON CONFLICT DO NOTHING",[req.socialUserId,req.params.id]);
    if(following) await req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT $2,'New follower',u.full_name||' started following you.','social_follow',jsonb_build_object('actorId',u.id) FROM users u WHERE u.id=$1 AND EXISTS(SELECT 1 FROM social_follows WHERE follower_id=$1 AND following_id=$2) AND COALESCE((SELECT followers FROM social_notification_preferences WHERE user_id=$2),TRUE)",[req.socialUserId,req.params.id]);
    return res.json({following});
  }catch{return res.status(503).json({error:"Follow could not be updated."});}
});
router.post("/users/:id/block",interactionLimit,requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)||req.params.id===req.socialUserId) return res.status(400).json({error:"Invalid account."});
  try{
    await req.app.locals.db.query("INSERT INTO social_blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[req.socialUserId,req.params.id]);
    await req.app.locals.db.query("DELETE FROM social_follows WHERE (follower_id=$1 AND following_id=$2) OR (follower_id=$2 AND following_id=$1)",[req.socialUserId,req.params.id]);
    return res.json({blocked:true});
  }catch{return res.status(503).json({error:"Account could not be blocked."});}
});
router.get("/blocks",requireAuth,async(req,res)=>{
  try{
    const r=await req.app.locals.db.query("SELECT u.id,u.username,u.full_name,p.avatar_url,b.created_at FROM social_blocks b JOIN users u ON u.id=b.blocked_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE b.blocker_id=$1 AND u.status='active' ORDER BY b.created_at DESC LIMIT 200",[req.socialUserId]);
    return res.set("Cache-Control","no-store").json({blockedUsers:r.rows});
  }catch{return res.status(503).json({error:"Blocked accounts are temporarily unavailable."});}
});
router.delete("/blocks/:id",interactionLimit,requireAuth,async(req,res)=>{
  if(!uuid(req.params.id)||req.params.id===req.socialUserId)return res.status(400).json({error:"Invalid account."});
  try{
    const r=await req.app.locals.db.query("DELETE FROM social_blocks WHERE blocker_id=$1 AND blocked_id=$2 RETURNING blocked_id",[req.socialUserId,req.params.id]);
    return r.rowCount?res.json({blocked:false}):res.status(404).json({error:"Blocked account not found."});
  }catch{return res.status(503).json({error:"Account could not be unblocked."});}
});
router.post("/reports",reportCreateLimit,requireAuth,async(req,res)=>{
  const b=req.body||{};
  if(!["post","comment","user"].includes(b.targetType)||!uuid(b.targetId)||!["spam","harassment","hate","violence","nudity","misinformation","impersonation","other"].includes(b.reason)|| (b.details!==undefined && (typeof b.details!=="string"||b.details.length>500)))
    return res.status(400).json({error:"Check the report details."});
  try{
    const r=await req.app.locals.db.query("INSERT INTO social_reports(reporter_id,target_type,target_id,reason,details) VALUES($1,$2,$3,$4,$5) RETURNING id,status,created_at",[req.socialUserId,b.targetType,b.targetId,b.reason,b.details||null]);
    return res.status(201).json({report:r.rows[0]});
  }catch{return res.status(503).json({error:"Report could not be submitted."});}
});
router.get("/moderation/reports",requireAuth,async(req,res)=>{
  try{
    const role=await req.app.locals.db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role_key IN ('moderator','content_manager','admin','super_admin') LIMIT 1",[req.socialUserId]);
    if(!role.rowCount) return res.status(403).json({error:"Moderator access required."});
    const r=await req.app.locals.db.query(
      `SELECT sr.id,sr.target_type,sr.target_id,sr.reason,sr.details,sr.status,sr.created_at,
        COALESCE(p.body,c.body,u.full_name) AS target_preview,
        COALESCE(p.user_id,c.user_id,u.id) AS target_owner_id,
        COALESCE(p.status,c.status,u.status) AS target_status
       FROM social_reports sr
       LEFT JOIN social_posts p ON sr.target_type='post' AND p.id=sr.target_id
       LEFT JOIN social_comments c ON sr.target_type='comment' AND c.id=sr.target_id
       LEFT JOIN users u ON sr.target_type='user' AND u.id=sr.target_id
       WHERE sr.status IN ('open','reviewing') ORDER BY sr.created_at ASC LIMIT 100`
    );
    return res.set("Cache-Control","no-store").json({reports:r.rows});
  }catch{return res.status(503).json({error:"Moderation queue is unavailable."});}
});
router.patch("/moderation/reports/:id",requireAuth,async(req,res)=>{
  if(!uuid(req.params.id))return res.status(400).json({error:"Invalid report."});
  const status=req.body?.status, action=req.body?.action;
  if(!["reviewing","actioned","dismissed"].includes(status) || (action!==undefined && action!=="remove_target") || (action==="remove_target" && status!=="actioned"))
    return res.status(400).json({error:"Choose a valid moderation action."});
  try{
    const role=await req.app.locals.db.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role_key IN ('moderator','content_manager','admin','super_admin') LIMIT 1",[req.socialUserId]);
    if(!role.rowCount)return res.status(403).json({error:"Moderator access required."});
    const client=await req.app.locals.db.connect();
    try{
      await client.query("BEGIN");
      const report=await client.query("SELECT target_type,target_id FROM social_reports WHERE id=$1 AND status IN ('open','reviewing') FOR UPDATE",[req.params.id]);
      if(!report.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Open report not found."});}
      if(action==="remove_target"){
        const target=report.rows[0];
        if(target.target_type==="user"){await client.query("ROLLBACK");return res.status(400).json({error:"User reports require a separate account review."});}
        const removed=target.target_type==="post"
          ? await client.query("UPDATE social_posts SET status='removed',updated_at=NOW() WHERE id=$1 AND status='published' RETURNING id",[target.target_id])
          : await client.query("UPDATE social_comments SET status='removed' WHERE id=$1 AND status='published' RETURNING id",[target.target_id]);
        if(!removed.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Reported content was already removed or not found."});}
      }
      const updated=await client.query("UPDATE social_reports SET status=$2,reviewed_at=NOW(),reviewed_by=$3 WHERE id=$1 RETURNING id,status,reviewed_at",[req.params.id,status,req.socialUserId]);
      await client.query("COMMIT");
      const { recordSecurityEvent } = require("../admin/audit");
      const auditRecorded = await recordSecurityEvent(req, {
        type: "social_report_reviewed",
        severity: status === "dismissed" ? "info" : "warning",
        userId: req.socialUserId,
        metadata: { report_id: req.params.id, target_type: report.rows[0].target_type, status, action: action || "review" }
      });
      return res.set("Cache-Control","no-store").json({report:updated.rows[0],targetRemoved:action==="remove_target",auditRecorded});
    }catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}
    finally{client.release();}
  }catch{return res.status(503).json({error:"Report status could not be updated."});}
});

/* 24-hour stories */
router.get("/stories/archive",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT s.id,s.media_url,s.media_type,s.caption,s.visibility,s.created_at,s.expires_at,
    (SELECT COUNT(*)::int FROM social_story_views v WHERE v.story_id=s.id) AS views
    FROM social_stories s WHERE s.user_id=$1 AND s.expires_at<=NOW()
    ORDER BY s.created_at DESC LIMIT 200`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({stories:r.rows});
 }catch{return res.status(503).json({error:"Story archive is temporarily unavailable."});}
});
router.get("/stories/mine",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT s.id,s.media_url,s.media_type,s.caption,s.visibility,s.created_at,s.expires_at,
    (SELECT COUNT(*)::int FROM social_story_views v WHERE v.story_id=s.id) AS views
    FROM social_stories s WHERE s.user_id=$1 ORDER BY s.created_at DESC LIMIT 200`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({stories:r.rows});
 }catch{return res.status(503).json({error:"Your stories are temporarily unavailable."});}
});
router.get("/story-highlights",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT h.id,h.title,h.created_at,h.updated_at,
    (SELECT s.media_url FROM social_story_highlight_items hi JOIN social_stories s ON s.id=hi.story_id WHERE hi.highlight_id=h.id ORDER BY hi.position,hi.added_at LIMIT 1) AS cover_url,
    (SELECT COUNT(*)::int FROM social_story_highlight_items hi WHERE hi.highlight_id=h.id) AS story_count
    FROM social_story_highlights h WHERE h.user_id=$1 ORDER BY h.updated_at DESC`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({highlights:r.rows});
 }catch{return res.status(503).json({error:"Highlights are temporarily unavailable."});}
});
router.get("/users/:id/story-highlights",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid member."});
 try{
  const allowed=await req.app.locals.db.query(
   "SELECT u.id FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.status='active' AND (COALESCE(p.profile_visibility,'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=u.id) OR u.id=$2) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2)))",
   [req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Member not found."});
  const r=await req.app.locals.db.query(
   `SELECT h.id,h.title,h.created_at,h.updated_at,
    (SELECT s.media_url FROM social_story_highlight_items hi JOIN social_stories s ON s.id=hi.story_id WHERE hi.highlight_id=h.id ORDER BY hi.position,hi.added_at LIMIT 1) AS cover_url,
    (SELECT COUNT(*)::int FROM social_story_highlight_items hi WHERE hi.highlight_id=h.id) AS story_count
    FROM social_story_highlights h WHERE h.user_id=$1 AND EXISTS(SELECT 1 FROM social_story_highlight_items hi JOIN social_stories s ON s.id=hi.story_id WHERE hi.highlight_id=h.id)
    ORDER BY h.updated_at DESC`,[req.params.id]);
  return res.set("Cache-Control","no-store").json({highlights:r.rows});
 }catch{return res.status(503).json({error:"Highlights are temporarily unavailable."});}
});
router.get("/story-highlights/:id",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid highlight."});
 try{
  const r=await req.app.locals.db.query(
   `SELECT h.id,h.title,h.user_id,u.username,u.full_name,p.avatar_url,
    s.id AS story_id,s.media_url,s.media_type,s.caption,s.created_at,s.expires_at
    FROM social_story_highlights h JOIN users u ON u.id=h.user_id LEFT JOIN user_profiles p ON p.user_id=u.id
    JOIN social_story_highlight_items hi ON hi.highlight_id=h.id JOIN social_stories s ON s.id=hi.story_id
    WHERE h.id=$1 AND u.status='active'
    AND (h.user_id=$2 OR ((COALESCE(p.profile_visibility,'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=h.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=h.user_id))))
    AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=h.user_id) OR (b.blocker_id=h.user_id AND b.blocked_id=$2)))
    ORDER BY hi.position,hi.added_at`,[req.params.id,req.socialUserId]);
  if(!r.rowCount)return res.status(404).json({error:"Highlight not found."});
  const first=r.rows[0];return res.set("Cache-Control","no-store").json({highlight:{id:first.id,title:first.title,user_id:first.user_id,username:first.username,full_name:first.full_name,avatar_url:first.avatar_url,stories:r.rows.map(x=>({id:x.story_id,media_url:x.media_url,media_type:x.media_type,caption:x.caption,created_at:x.created_at,expires_at:x.expires_at}))}});
 }catch{return res.status(503).json({error:"Highlight could not be opened."});}
});
router.post("/story-highlights",requireAuth,async(req,res)=>{
 const title=typeof req.body?.title==="string"?req.body.title.trim():"";
 const ids=Array.isArray(req.body?.storyIds)?[...new Set(req.body.storyIds)]:[];
 if(!title||title.length>40||ids.length<1||ids.length>20||ids.some(id=>!uuid(id)))return res.status(400).json({error:"Enter a title and choose 1–20 of your stories."});
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  const owned=await client.query("SELECT id FROM social_stories WHERE user_id=$1 AND id=ANY($2::uuid[])",[req.socialUserId,ids]);
  if(owned.rowCount!==ids.length){await client.query("ROLLBACK");return res.status(403).json({error:"Highlights can contain only your own stories."});}
  const h=await client.query("INSERT INTO social_story_highlights(user_id,title) VALUES($1,$2) RETURNING id,title,created_at",[req.socialUserId,title]);
  for(let i=0;i<ids.length;i++)await client.query("INSERT INTO social_story_highlight_items(highlight_id,story_id,position) VALUES($1,$2,$3)",[h.rows[0].id,ids[i],i]);
  await client.query("COMMIT");return res.status(201).json({highlight:{...h.rows[0],story_count:ids.length}});
 }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Highlight could not be created."});}finally{client.release();}
});
router.patch("/story-highlights/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid highlight."});
 const title=typeof req.body?.title==="string"?req.body.title.trim():"";
 if(!title||title.length>40)return res.status(400).json({error:"Highlight title must be 1–40 characters."});
 try{const r=await req.app.locals.db.query("UPDATE social_story_highlights SET title=$3,updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id,title,updated_at",[req.params.id,req.socialUserId,title]);return r.rowCount?res.json({highlight:r.rows[0]}):res.status(404).json({error:"Highlight not found."});}
 catch{return res.status(503).json({error:"Highlight could not be renamed."});}
});
router.delete("/story-highlights/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid highlight."});
 try{const r=await req.app.locals.db.query("DELETE FROM social_story_highlights WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.socialUserId]);return r.rowCount?res.json({ok:true}):res.status(404).json({error:"Highlight not found."});}
 catch{return res.status(503).json({error:"Highlight could not be deleted."});}
});
router.get("/stories",async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT s.id,s.user_id,s.media_url,s.media_type,s.caption,s.visibility,s.created_at,s.expires_at,
    u.username,u.full_name,p.avatar_url,
    (SELECT COUNT(*)::int FROM social_story_views v WHERE v.story_id=s.id) AS views,
    CASE WHEN $1::uuid IS NULL THEN false ELSE EXISTS(SELECT 1 FROM social_story_views v WHERE v.story_id=s.id AND v.viewer_id=$1) END AS viewed
    FROM social_stories s JOIN users u ON u.id=s.user_id LEFT JOIN user_profiles p ON p.user_id=u.id
    WHERE s.expires_at>NOW() AND (COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR s.user_id=$1 OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$1 AND pf.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$1 AND f.following_id=s.user_id))
    AND ($1::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$1)))
    ORDER BY s.created_at DESC LIMIT 100`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({stories:r.rows});
 }catch{return res.status(503).json({error:"Stories are temporarily unavailable."});}
});
router.post("/stories",storyCreateLimit,requireAuth,async(req,res)=>{
 const b=req.body||{},caption=typeof b.caption==="string"?b.caption.trim():"";
 if(typeof b.publicId!=="string"||b.publicId.length>255||typeof b.url!=="string"||!b.url.startsWith("https://res.cloudinary.com/")||!b.url.includes("/upload/")||!["image","video"].includes(b.type)||caption.length>240||!["public","followers"].includes(b.visibility||"public"))
  return res.status(400).json({error:"Check your story media and caption."});
 try{
  const owned=await req.app.locals.db.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,b.publicId,b.url,b.type]);
  if(!owned.rowCount)return res.status(403).json({error:"This media does not belong to your account."});
  const r=await req.app.locals.db.query("INSERT INTO social_stories(user_id,media_public_id,media_url,media_type,caption,visibility) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,media_url,media_type,caption,visibility,created_at,expires_at",[req.socialUserId,b.publicId,b.url,b.type,caption,b.visibility||"public"]);
  return res.status(201).json({story:r.rows[0]});
 }catch{return res.status(503).json({error:"Story could not be published."});}
});
router.get("/stories/:id/interactions",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{
  const allowed=await req.app.locals.db.query("SELECT s.id FROM social_stories s WHERE s.id=$1 AND s.expires_at>NOW() AND (s.user_id=$2 OR ((COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)))) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2)))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Story not found."});
  const r=await req.app.locals.db.query("SELECT COUNT(*)::int AS count,COUNT(*) FILTER(WHERE reaction='like')::int AS likes,COUNT(*) FILTER(WHERE reaction='love')::int AS loves,COUNT(*) FILTER(WHERE reaction='care')::int AS cares,COUNT(*) FILTER(WHERE reaction='haha')::int AS hahas,COUNT(*) FILTER(WHERE reaction='wow')::int AS wows,(SELECT reaction FROM social_story_reactions WHERE story_id=$1 AND user_id=$2) AS my_reaction FROM social_story_reactions WHERE story_id=$1",[req.params.id,req.socialUserId]);
  const replies=await req.app.locals.db.query("SELECT COUNT(*)::int AS count FROM social_story_replies WHERE story_id=$1",[req.params.id]);
  return res.set("Cache-Control","no-store").json({reactions:r.rows[0],reply_count:replies.rows[0].count});
 }catch{return res.status(503).json({error:"Story interactions are temporarily unavailable."});}
});
router.post("/stories/:id/reaction",interactionLimit,requireAuth,async(req,res)=>{
 const reaction=req.body?.reaction;
 if(!uuid(req.params.id)||!["like","love","care","haha","wow"].includes(reaction))return res.status(400).json({error:"Choose a valid story reaction."});
 try{
  const allowed=await req.app.locals.db.query("SELECT s.user_id FROM social_stories s WHERE s.id=$1 AND s.expires_at>NOW() AND (s.user_id=$2 OR ((COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)))) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Story not found."});
  await req.app.locals.db.query("INSERT INTO social_story_reactions(story_id,user_id,reaction) VALUES($1,$2,$3) ON CONFLICT(story_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction,created_at=NOW()",[req.params.id,req.socialUserId,reaction]);
  if(allowed.rows[0].user_id!==req.socialUserId)req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT $1,'Story reaction','Someone reacted to your story.','social_story_reaction',jsonb_build_object('storyId',$2,'actorId',$3) WHERE COALESCE((SELECT likes FROM social_notification_preferences WHERE user_id=$1),TRUE)",[allowed.rows[0].user_id,req.params.id,req.socialUserId]).catch(()=>{});
  return res.json({ok:true,reaction});
 }catch{return res.status(503).json({error:"Story reaction could not be saved."});}
});
router.delete("/stories/:id/reaction",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{const r=await req.app.locals.db.query("DELETE FROM social_story_reactions WHERE story_id=$1 AND user_id=$2 RETURNING story_id",[req.params.id,req.socialUserId]);return res.json({ok:true,removed:!!r.rowCount});}
 catch{return res.status(503).json({error:"Story reaction could not be removed."});}
});
router.get("/stories/:id/replies",async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{
  const allowed=await req.app.locals.db.query("SELECT s.id FROM social_stories s WHERE s.id=$1 AND s.expires_at>NOW() AND (s.user_id=$2 OR ((COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)))) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Story not found."});
  const r=await req.app.locals.db.query("SELECT c.id,c.body,c.created_at,u.id AS user_id,u.username,u.full_name,p.avatar_url FROM social_story_replies c JOIN users u ON u.id=c.user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE c.story_id=$1 AND u.status='active' ORDER BY c.created_at DESC LIMIT 50",[req.params.id]);
  return res.set("Cache-Control","no-store").json({replies:r.rows.reverse()});
 }catch{return res.status(503).json({error:"Story replies are temporarily unavailable."});}
});
router.post("/stories/:id/replies",commentCreateLimit,requireAuth,async(req,res)=>{
 const body=typeof req.body?.body==="string"?req.body.body.trim():"";
 if(!uuid(req.params.id)||!body||body.length>500)return res.status(400).json({error:"Write a reply of up to 500 characters."});
 try{
  const allowed=await req.app.locals.db.query("SELECT s.user_id FROM social_stories s WHERE s.id=$1 AND s.expires_at>NOW() AND (s.user_id=$2 OR ((COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)))) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Story not found."});
  const r=await req.app.locals.db.query("INSERT INTO social_story_replies(story_id,user_id,body) VALUES($1,$2,$3) RETURNING id,body,created_at",[req.params.id,req.socialUserId,body]);
  if(allowed.rows[0].user_id!==req.socialUserId)req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT $1,'Story reply','Someone replied to your story.','social_story_reply',jsonb_build_object('storyId',$2,'replyId',$3,'actorId',$4) WHERE COALESCE((SELECT comments FROM social_notification_preferences WHERE user_id=$1),TRUE)",[allowed.rows[0].user_id,req.params.id,r.rows[0].id,req.socialUserId]).catch(()=>{});
  return res.status(201).json({reply:r.rows[0]});
 }catch{return res.status(503).json({error:"Story reply could not be sent."});}
});
router.delete("/stories/:storyId/replies/:replyId",requireAuth,async(req,res)=>{
 if(!uuid(req.params.storyId)||!uuid(req.params.replyId))return res.status(400).json({error:"Invalid reply."});
 try{const r=await req.app.locals.db.query("DELETE FROM social_story_replies WHERE id=$1 AND story_id=$2 AND user_id=$3 RETURNING id",[req.params.replyId,req.params.storyId,req.socialUserId]);return r.rowCount?res.json({ok:true}):res.status(404).json({error:"Reply not found."});}
 catch{return res.status(503).json({error:"Reply could not be deleted."});}
});
router.post("/stories/:id/view",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{
  const allowed=await req.app.locals.db.query("SELECT s.id FROM social_stories s WHERE s.id=$1 AND s.expires_at>NOW() AND (s.user_id=$2 OR ((COALESCE((SELECT profile_visibility FROM user_profiles WHERE user_id=s.user_id),'public')='public' OR EXISTS(SELECT 1 FROM social_follows pf WHERE pf.follower_id=$2 AND pf.following_id=s.user_id)) AND (s.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=s.user_id)))) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!allowed.rowCount)return res.status(404).json({error:"Story not found."});
  await req.app.locals.db.query("INSERT INTO social_story_views(story_id,viewer_id) VALUES($1,$2) ON CONFLICT(story_id,viewer_id) DO UPDATE SET viewed_at=NOW()",[req.params.id,req.socialUserId]);
  return res.json({ok:true});
 }catch{return res.status(503).json({error:"Story view could not be saved."});}
});
router.get("/stories/:id/views",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{
  const owner=await req.app.locals.db.query("SELECT id FROM social_stories WHERE id=$1 AND user_id=$2 AND expires_at>NOW()",[req.params.id,req.socialUserId]);
  if(!owner.rowCount)return res.status(404).json({error:"Story not found or you are not its owner."});
  const r=await req.app.locals.db.query(
   `SELECT v.viewed_at,u.id AS user_id,u.username,u.full_name,p.avatar_url
    FROM social_story_views v JOIN users u ON u.id=v.viewer_id
    LEFT JOIN user_profiles p ON p.user_id=u.id
    WHERE v.story_id=$1 AND u.status='active'
    ORDER BY v.viewed_at DESC LIMIT 500`,[req.params.id]);
  return res.set("Cache-Control","no-store").json({viewers:r.rows,count:r.rowCount});
 }catch{return res.status(503).json({error:"Story viewers are temporarily unavailable."});}
});
router.delete("/stories/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid story."});
 try{
  const r=await req.app.locals.db.query("DELETE FROM social_stories WHERE id=$1 AND user_id=$2 RETURNING id",[req.params.id,req.socialUserId]);
  return r.rowCount?res.json({ok:true}):res.status(404).json({error:"Story not found."});
 }catch{return res.status(503).json({error:"Story could not be removed."});}
});


/* Private one-to-one direct messages */
router.get("/conversations",requireAuth,async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT c.id,c.last_message_at,u.id AS other_user_id,u.username,u.full_name,p.avatar_url,
    lm.body AS last_message,lm.created_at AS last_message_created_at,
    (SELECT COUNT(*)::int FROM social_messages m WHERE m.conversation_id=c.id AND m.sender_id<>$1 AND m.read_at IS NULL) AS unread_count
    FROM social_conversations c
    JOIN users u ON u.id=CASE WHEN c.participant_one_id=$1 THEN c.participant_two_id ELSE c.participant_one_id END
    LEFT JOIN user_profiles p ON p.user_id=u.id
    LEFT JOIN LATERAL (SELECT body,created_at FROM social_messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) lm ON true
    WHERE (c.participant_one_id=$1 OR c.participant_two_id=$1) AND u.status='active'
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
    ORDER BY c.last_message_at DESC LIMIT 50`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({conversations:r.rows});
 }catch{return res.status(503).json({error:"Messages are temporarily unavailable."});}
});
router.post("/conversations",requireAuth,async(req,res)=>{
 const other=typeof req.body?.userId==="string"?req.body.userId:"";
 if(!uuid(other)||other===req.socialUserId)return res.status(400).json({error:"Choose a valid member."});
 try{
  const member=await req.app.locals.db.query("SELECT id FROM users WHERE id=$1 AND status='active'",[other]);
  if(!member.rowCount)return res.status(404).json({error:"Member not found."});
  const blocked=await req.app.locals.db.query("SELECT 1 FROM social_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1",[req.socialUserId,other]);
  if(blocked.rowCount)return res.status(403).json({error:"Messaging is unavailable for this account."});
  const r=await req.app.locals.db.query(
   "INSERT INTO social_conversations(participant_one_id,participant_two_id) VALUES(LEAST($1::uuid,$2::uuid),GREATEST($1::uuid,$2::uuid)) ON CONFLICT(participant_one_id,participant_two_id) DO UPDATE SET last_message_at=social_conversations.last_message_at RETURNING id",
   [req.socialUserId,other]);
  return res.status(201).json({conversationId:r.rows[0].id});
 }catch{return res.status(503).json({error:"Conversation could not be opened."});}
});
router.get("/conversations/:id/messages",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid conversation."});
 const limit=Math.min(50,Math.max(1,Number.parseInt(req.query.limit,10)||40));
 const before=typeof req.query.before==="string"&&uuid(req.query.before)?req.query.before:null;
 try{
  const member=await req.app.locals.db.query("SELECT c.id FROM social_conversations c WHERE c.id=$1 AND (c.participant_one_id=$2 OR c.participant_two_id=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=CASE WHEN c.participant_one_id=$2 THEN c.participant_two_id ELSE c.participant_one_id END) OR (b.blocker_id=CASE WHEN c.participant_one_id=$2 THEN c.participant_two_id ELSE c.participant_one_id END AND b.blocked_id=$2))",[req.params.id,req.socialUserId]);
  if(!member.rowCount)return res.status(404).json({error:"Conversation not found."});
  const values=[req.params.id,limit];let cursorSql="";
  if(before){values.push(before);cursorSql=" AND m.created_at < (SELECT created_at FROM social_messages WHERE id=$3 AND conversation_id=$1)";}
  const r=await req.app.locals.db.query(
   `SELECT m.id,m.sender_id,m.body,m.media,m.read_at,m.created_at FROM social_messages m
    WHERE m.conversation_id=$1 ${cursorSql} ORDER BY m.created_at DESC LIMIT $2`,values);
  return res.set("Cache-Control","no-store").json({messages:r.rows.reverse()});
 }catch{return res.status(503).json({error:"Messages could not be loaded."});}
});
router.post("/conversations/:id/messages",messageCreateLimit,requireAuth,async(req,res)=>{
  const body=typeof req.body?.body==="string"?req.body.body.trim():"";
  const media=Array.isArray(req.body?.media)?req.body.media:[];
  if(!uuid(req.params.id)||body.length>2000||(!body&&!media.length)||media.length>4)return res.status(400).json({error:"Write a message or attach up to 4 files."});
  for(const item of media){if(!item||typeof item.publicId!=="string"||typeof item.url!=="string"||typeof item.name!=="string"||!["image","video","raw"].includes(item.type)||item.publicId.length>255||item.url.length>1000||item.name.length>160)return res.status(400).json({error:"One of the attachments is invalid."});}
  const client=await req.app.locals.db.connect();
  try{
   await client.query("BEGIN");
   const conv=await client.query("SELECT participant_one_id,participant_two_id FROM social_conversations WHERE id=$1 AND (participant_one_id=$2 OR participant_two_id=$2) FOR UPDATE",[req.params.id,req.socialUserId]);
   if(!conv.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Conversation not found."});}
   const recipient=conv.rows[0].participant_one_id===req.socialUserId?conv.rows[0].participant_two_id:conv.rows[0].participant_one_id;
   const blocked=await client.query("SELECT 1 FROM social_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1) LIMIT 1",[req.socialUserId,recipient]);
   if(blocked.rowCount){await client.query("ROLLBACK");return res.status(403).json({error:"Messaging is unavailable for this account."});}
   for(const item of media){const owned=await client.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,item.publicId,item.url,item.type]);if(!owned.rowCount){await client.query("ROLLBACK");return res.status(403).json({error:"An attachment does not belong to this account."});}}
   const saved=await client.query("INSERT INTO social_messages(conversation_id,sender_id,body,media) VALUES($1,$2,$3,$4::jsonb) RETURNING id,sender_id,body,media,read_at,created_at",[req.params.id,req.socialUserId,body,JSON.stringify(media)]);
   await client.query("UPDATE social_conversations SET last_message_at=NOW() WHERE id=$1",[req.params.id]);
   await client.query("COMMIT");
   req.app.locals.db.query("INSERT INTO notifications(user_id,title,body,kind,data) SELECT $1,'New message','You received a new Ethio Social message.','social_message',jsonb_build_object('conversationId',$2,'messageId',$3) WHERE COALESCE((SELECT messages FROM social_notification_preferences WHERE user_id=$1),TRUE)",[recipient,req.params.id,saved.rows[0].id]).catch(err=>console.error("social_message_notification_failed",{code:err.code||null}));
   return res.status(201).json({message:saved.rows[0]});
  }catch(err){await client.query("ROLLBACK").catch(()=>{});console.error("social_message_send_failed",{code:err.code||null,constraint:err.constraint||null});return res.status(503).json({error:"Message could not be sent. Please try again."});}
  finally{client.release();}
 });
router.post("/conversations/:id/read",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid conversation."});
 try{
  const r=await req.app.locals.db.query(
   "UPDATE social_messages SET read_at=NOW() WHERE conversation_id=$1 AND sender_id<>$2 AND read_at IS NULL AND EXISTS(SELECT 1 FROM social_conversations c WHERE c.id=$1 AND (c.participant_one_id=$2 OR c.participant_two_id=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=CASE WHEN c.participant_one_id=$2 THEN c.participant_two_id ELSE c.participant_one_id END) OR (b.blocker_id=CASE WHEN c.participant_one_id=$2 THEN c.participant_two_id ELSE c.participant_one_id END AND b.blocked_id=$2))) RETURNING id",
   [req.params.id,req.socialUserId]);
  await req.app.locals.db.query("UPDATE notifications SET read_at=COALESCE(read_at,NOW()) WHERE user_id=$1 AND kind='social_message' AND data->>'conversationId'=$2 AND read_at IS NULL",[req.socialUserId,req.params.id]);
  return res.json({ok:true,markedRead:r.rowCount});
 }catch{return res.status(503).json({error:"Messages could not be marked as read."});}
});


/* WebRTC one-to-one audio/video call signaling. Media stays peer-to-peer. */
router.get("/calls/ice-servers",requireAuth,async(req,res)=>{
 const env=req.app.locals.authEnv||process.env;
 const iceServers=[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}];
 const urls=String(env.SOCIAL_TURN_URLS||"").split(",").map(x=>x.trim()).filter(Boolean);
 if(urls.length&&env.SOCIAL_TURN_USERNAME&&env.SOCIAL_TURN_CREDENTIAL)iceServers.push({urls,username:env.SOCIAL_TURN_USERNAME,credential:env.SOCIAL_TURN_CREDENTIAL});
 return res.set("Cache-Control","no-store").json({iceServers,relayConfigured:iceServers.length>2});
});
router.get("/calls/incoming",requireAuth,async(req,res)=>{
 try{
  await req.app.locals.db.query("UPDATE social_calls SET status='missed',ended_at=NOW() WHERE callee_id=$1 AND status='ringing' AND created_at<NOW()-INTERVAL '90 seconds'",[req.socialUserId]);
  const r=await req.app.locals.db.query(
   `SELECT c.id,c.conversation_id,c.call_type,c.status,c.created_at,u.id AS caller_id,u.username,u.full_name,p.avatar_url
    FROM social_calls c JOIN users u ON u.id=c.caller_id LEFT JOIN user_profiles p ON p.user_id=u.id
    WHERE c.callee_id=$1 AND c.status='ringing' AND c.created_at>NOW()-INTERVAL '90 seconds'
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$1 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$1))
    ORDER BY c.created_at DESC LIMIT 5`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({calls:r.rows});
 }catch{return res.status(503).json({error:"Incoming calls are temporarily unavailable."});}
});
router.post("/conversations/:id/calls",interactionLimit,requireAuth,async(req,res)=>{
 const type=req.body?.type;
 const offer=req.body?.offer;
 if(!uuid(req.params.id)||!["audio","video"].includes(type)||!offer||typeof offer!=="object"||Array.isArray(offer)||JSON.stringify(offer).length>30000)
  return res.status(400).json({error:"Invalid call request."});
 const db=req.app.locals.db;
 let client,committed=false;
 try{
  client=await db.connect();
  await client.query("BEGIN");
  const c=await client.query(
   `SELECT participant_one_id,participant_two_id FROM social_conversations
    WHERE id=$1 AND (participant_one_id=$2 OR participant_two_id=$2)`,[req.params.id,req.socialUserId]);
  if(!c.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Conversation not found."});}
  const recipient=c.rows[0].participant_one_id===req.socialUserId?c.rows[0].participant_two_id:c.rows[0].participant_one_id;
  const block=await client.query("SELECT 1 FROM social_blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)",[req.socialUserId,recipient]);
  if(block.rowCount){await client.query("ROLLBACK");return res.status(403).json({error:"Calling is unavailable for this account."});}
  const call=await client.query(
   "INSERT INTO social_calls(conversation_id,caller_id,callee_id,call_type) VALUES($1,$2,$3,$4) RETURNING id,conversation_id,call_type,status,created_at",
   [req.params.id,req.socialUserId,recipient,type]);
  await client.query("INSERT INTO social_call_signals(call_id,sender_id,signal_type,payload) VALUES($1,$2,'offer',$3::jsonb)",[call.rows[0].id,req.socialUserId,JSON.stringify(offer)]);
  await client.query("COMMIT");
  committed=true;
  await client.query(
   "INSERT INTO notifications(user_id,title,body,kind,data) VALUES($1,$2,$3,'social_call',$4::jsonb)",
   [recipient,type==="video"?"Incoming video call":"Incoming audio call","Someone is calling you on Ethio Social.",JSON.stringify({callId:call.rows[0].id,conversationId:req.params.id,callType:type})]
  ).catch(()=>{});
  return res.status(201).json({call:call.rows[0],recipientId:recipient,iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});
 }catch(e){
  if(client&&!committed)await client.query("ROLLBACK").catch(()=>{});
  if(e&&e.code==="23505")return res.status(409).json({error:"A call is already active in this conversation."});
  return res.status(503).json({error:"Call could not be started."});
 }finally{client?.release();}
});
router.get("/calls/:id",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid call."});
 const after=Math.max(0,Number.parseInt(req.query.after,10)||0);
 try{
  const call=await req.app.locals.db.query(
   `SELECT c.id,c.conversation_id,c.caller_id,c.callee_id,c.call_type,c.status,c.created_at,c.answered_at,c.ended_at,
    u.full_name AS caller_name,u.username AS caller_username
    FROM social_calls c JOIN users u ON u.id=c.caller_id
    WHERE c.id=$1 AND (c.caller_id=$2 OR c.callee_id=$2)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=CASE WHEN c.caller_id=$2 THEN c.callee_id ELSE c.caller_id END) OR (b.blocker_id=CASE WHEN c.caller_id=$2 THEN c.callee_id ELSE c.caller_id END AND b.blocked_id=$2))`,
   [req.params.id,req.socialUserId]);
  if(!call.rowCount)return res.status(404).json({error:"Call not found."});
  const signals=await req.app.locals.db.query(
   "SELECT id,signal_type,payload,sender_id,created_at FROM social_call_signals WHERE call_id=$1 AND id>$2 AND sender_id<>$3 ORDER BY id ASC LIMIT 100",
   [req.params.id,after,req.socialUserId]);
  return res.set("Cache-Control","no-store").json({call:call.rows[0],signals:signals.rows});
 }catch{return res.status(503).json({error:"Call status is unavailable."});}
});
router.post("/calls/:id/signals",interactionLimit,requireAuth,async(req,res)=>{
 const type=req.body?.type,payload=req.body?.payload;
 if(!uuid(req.params.id)||!["answer","ice"].includes(type)||!payload||typeof payload!=="object"||JSON.stringify(payload).length>30000)
  return res.status(400).json({error:"Invalid call signal."});
 try{
  const call=await req.app.locals.db.query("SELECT id,callee_id FROM social_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','accepted') AND created_at>NOW()-INTERVAL '30 minutes'",[req.params.id,req.socialUserId]);
  if(!call.rowCount)return res.status(404).json({error:"Active call not found."});
  if(type==="answer"&&call.rows[0].callee_id!==req.socialUserId)return res.status(403).json({error:"Only the receiving member can answer this call."});
  const r=await req.app.locals.db.query("INSERT INTO social_call_signals(call_id,sender_id,signal_type,payload) VALUES($1,$2,$3,$4::jsonb) RETURNING id",[req.params.id,req.socialUserId,type,JSON.stringify(payload)]);
  return res.status(201).json({ok:true,signalId:r.rows[0].id});
 }catch{return res.status(503).json({error:"Call signal could not be sent."});}
});
router.patch("/calls/:id",requireAuth,async(req,res)=>{
 const status=req.body?.status;
 if(!uuid(req.params.id)||!["accepted","rejected","ended","missed"].includes(status))return res.status(400).json({error:"Invalid call status."});
 const db=req.app.locals.db;let client,committed=false;
 try{
  client=await db.connect();await client.query("BEGIN");
  const call=await client.query("SELECT caller_id,callee_id,status FROM social_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) FOR UPDATE",[req.params.id,req.socialUserId]);
  if(!call.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Call not found."});}
  const row=call.rows[0];
  if(status==="accepted"&&row.callee_id!==req.socialUserId){await client.query("ROLLBACK");return res.status(403).json({error:"Only the receiving member can accept this call."});}
  if(status==="rejected"&&row.callee_id!==req.socialUserId){await client.query("ROLLBACK");return res.status(403).json({error:"Only the receiving member can reject this call."});}
  if(status==="missed"&&row.callee_id!==req.socialUserId){await client.query("ROLLBACK");return res.status(403).json({error:"Invalid call action."});}
  const updated=await client.query(
   "UPDATE social_calls SET status=$2,answered_at=CASE WHEN $2='accepted' THEN NOW() ELSE answered_at END,ended_at=CASE WHEN $2 IN ('rejected','ended','missed') THEN NOW() ELSE ended_at END WHERE id=$1 AND status IN ('ringing','accepted') RETURNING id,status,answered_at,ended_at",
   [req.params.id,status]);
  if(!updated.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"This call has already finished."});}
  await client.query("COMMIT");committed=true;
  return res.json({call:updated.rows[0]});
 }catch{
  if(client&&!committed)await client.query("ROLLBACK").catch(()=>{});
  return res.status(503).json({error:"Call status could not be updated."});
 }finally{client?.release();}
});


/* Video view insights: one counted view per signed-in account and video. */
/* Creator analytics: one feed impression per account, post and day. */
router.post("/posts/:id/impression",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid post."});
 try{
  const visible=await req.app.locals.db.query(
   `SELECT p.id,p.user_id FROM social_posts p LEFT JOIN user_profiles up ON up.user_id=p.user_id
    WHERE p.id=$1 AND p.status='published'
    AND (p.user_id=$2 OR p.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))`,
   [req.params.id,req.socialUserId]);
  if(!visible.rowCount)return res.status(404).json({error:"Post not found."});
  if(visible.rows[0].user_id===req.socialUserId)return res.json({recorded:false});
  await req.app.locals.db.query("INSERT INTO social_post_impressions(post_id,user_id) VALUES($1,$2) ON CONFLICT(post_id,user_id,impression_day) DO NOTHING",[req.params.id,req.socialUserId]);
  const counts=await req.app.locals.db.query("SELECT COUNT(*)::int AS impressions,COUNT(DISTINCT user_id)::int AS reach FROM social_post_impressions WHERE post_id=$1",[req.params.id]);
  return res.set("Cache-Control","no-store").json({recorded:true,...counts.rows[0]});
 }catch{return res.status(503).json({error:"Post impression could not be recorded."});}
});
router.post("/posts/:id/share",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid post."});
 try{
  const visible=await req.app.locals.db.query(
   `SELECT p.id FROM social_posts p LEFT JOIN user_profiles up ON up.user_id=p.user_id
    WHERE p.id=$1 AND p.status='published' AND (p.user_id=$2 OR p.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))`,
   [req.params.id,req.socialUserId]);
  if(!visible.rowCount)return res.status(404).json({error:"Post not found."});
  await req.app.locals.db.query("INSERT INTO social_post_shares(post_id,user_id) VALUES($1,$2)",[req.params.id,req.socialUserId]);
  return res.json({ok:true});
 }catch{return res.status(503).json({error:"Share could not be recorded."});}
});
router.get("/creator/analytics",requireAuth,async(req,res)=>{
 const days=Math.min(90,Math.max(7,Number.parseInt(req.query.days,10)||30));
 try{
  const q=await req.app.locals.db.query(
   `WITH mine AS (SELECT id,created_at FROM social_posts WHERE user_id=$1 AND status='published')
    SELECT (SELECT COUNT(*)::int FROM mine WHERE created_at>=NOW()-($2::int||' days')::interval) AS posts,
     (SELECT COUNT(*)::int FROM social_post_impressions i JOIN mine p ON p.id=i.post_id WHERE i.impression_day>=CURRENT_DATE-($2::int-1)) AS impressions,
     (SELECT COUNT(DISTINCT i.user_id)::int FROM social_post_impressions i JOIN mine p ON p.id=i.post_id WHERE i.impression_day>=CURRENT_DATE-($2::int-1)) AS reach,
     (SELECT COUNT(*)::int FROM social_post_views v JOIN mine p ON p.id=v.post_id WHERE v.viewed_at>=NOW()-($2::int||' days')::interval) AS video_views,
     (SELECT COUNT(*)::int FROM social_likes l JOIN mine p ON p.id=l.post_id WHERE l.created_at>=NOW()-($2::int||' days')::interval) AS likes,
     (SELECT COUNT(*)::int FROM social_comments c JOIN mine p ON p.id=c.post_id WHERE c.status='published' AND c.created_at>=NOW()-($2::int||' days')::interval) AS comments,
     (SELECT COUNT(*)::int FROM social_post_shares sh JOIN mine p ON p.id=sh.post_id WHERE sh.shared_at>=NOW()-($2::int||' days')::interval) AS shares,
     (SELECT COUNT(*)::int FROM social_bookmarks b JOIN mine p ON p.id=b.post_id WHERE b.created_at>=NOW()-($2::int||' days')::interval) AS saves`,
   [req.socialUserId,days]);
  const a=q.rows[0],engagement=Number(a.likes)+Number(a.comments)+Number(a.shares)+Number(a.saves);
  return res.set("Cache-Control","no-store").json({periodDays:days,...a,engagement,engagementRate:Number(a.reach)>0?Number((engagement/Number(a.reach)*100).toFixed(2)):0});
 }catch{return res.status(503).json({error:"Creator analytics are temporarily unavailable."});}
});
router.post("/posts/:id/view",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid post."});
 try{
  const post=await req.app.locals.db.query(
   `SELECT p.id,p.user_id,p.media,COALESCE(up.show_video_views,TRUE) AS show_video_views
    FROM social_posts p LEFT JOIN user_profiles up ON up.user_id=p.user_id
    WHERE p.id=$1 AND p.status='published'
    AND (p.user_id=$2 OR p.visibility='public' OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND (COALESCE(up.profile_visibility,'public')='public' OR p.user_id=$2 OR EXISTS(SELECT 1 FROM social_follows f WHERE f.follower_id=$2 AND f.following_id=p.user_id))
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))`,
   [req.params.id,req.socialUserId]);
  if(!post.rowCount)return res.status(404).json({error:"Video not found."});
  if(!Array.isArray(post.rows[0].media)||!post.rows[0].media.some(m=>m.type==="video"))return res.status(400).json({error:"This post has no video."});
  if(post.rows[0].user_id!==req.socialUserId)await req.app.locals.db.query("INSERT INTO social_post_views(post_id,user_id) VALUES($1,$2) ON CONFLICT(post_id,user_id) DO NOTHING",[req.params.id,req.socialUserId]);
  const count=await req.app.locals.db.query("SELECT COUNT(*)::int AS count FROM social_post_views WHERE post_id=$1",[req.params.id]);
  return res.set("Cache-Control","no-store").json({count:count.rows[0].count,visible:post.rows[0].user_id===req.socialUserId||post.rows[0].show_video_views,isOwner:post.rows[0].user_id===req.socialUserId});
 }catch{return res.status(503).json({error:"Video views are temporarily unavailable."});}
});
router.get("/posts/:id/viewers",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid post."});
 try{
  const owner=await req.app.locals.db.query("SELECT p.user_id FROM social_posts p WHERE p.id=$1 AND p.status='published'",[req.params.id]);
  if(!owner.rowCount||owner.rows[0].user_id!==req.socialUserId)return res.status(403).json({error:"Only the video owner can view its audience list."});
  const viewers=await req.app.locals.db.query(
   `SELECT u.id,u.username,u.full_name,up.avatar_url,v.viewed_at
    FROM social_post_views v JOIN users u ON u.id=v.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
    WHERE v.post_id=$1 AND u.status='active' AND NOT EXISTS(
     SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=$2))
    ORDER BY v.viewed_at DESC LIMIT 200`,[req.params.id,req.socialUserId]);
  return res.set("Cache-Control","no-store").json({viewers:viewers.rows});
 }catch{return res.status(503).json({error:"Video audience is temporarily unavailable."});}
});
router.get("/video-view-preference",requireAuth,async(req,res)=>{
 try{const r=await req.app.locals.db.query("SELECT COALESCE(show_video_views,TRUE) AS show_video_views FROM user_profiles WHERE user_id=$1",[req.socialUserId]);return res.json({showVideoViews:r.rows[0]?.show_video_views??true})}
 catch{return res.status(503).json({error:"Preference could not be loaded."});}
});
router.patch("/video-view-preference",requireAuth,async(req,res)=>{
 if(typeof req.body?.showVideoViews!=="boolean")return res.status(400).json({error:"Choose whether video views are visible."});
 try{const r=await req.app.locals.db.query("INSERT INTO user_profiles(user_id,show_video_views) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET show_video_views=EXCLUDED.show_video_views,updated_at=NOW() RETURNING show_video_views",[req.socialUserId,req.body.showVideoViews]);return res.json({showVideoViews:r.rows[0].show_video_views})}
 catch{return res.status(503).json({error:"Preference could not be saved."});}
});

/* Canonical Ethio Social communities API. Legacy /groups paths remain compatible. */
const communityRequest=req=>req.originalUrl.includes("/communities");
const listCommunities=async(req,res)=>{
 try{
  const r=await req.app.locals.db.query(
   `SELECT g.id,g.name,g.description,g.avatar_url,g.visibility,g.created_at,gm.role,
    (SELECT COUNT(*)::int FROM social_group_members x WHERE x.group_id=g.id) AS member_count
    FROM social_groups g JOIN social_group_members gm ON gm.group_id=g.id
    WHERE gm.user_id=$1 ORDER BY g.created_at DESC LIMIT 100`,[req.socialUserId]);
  return res.set("Cache-Control","no-store").json({[communityRequest(req)?"communities":"groups"]:r.rows});
 }catch{return res.status(503).json({error:"Communities could not be loaded."});}
};
router.get("/communities",requireAuth,listCommunities);
router.get("/groups",requireAuth,listCommunities);

const createCommunity=async(req,res)=>{
 const name=typeof req.body?.name==="string"?req.body.name.trim():"";
 const description=typeof req.body?.description==="string"?req.body.description.trim():"";
 const visibility=req.body?.visibility===undefined?"public":req.body.visibility;
 if(name.length<2||name.length>80||description.length>300||!["public","private"].includes(visibility))
  return res.status(400).json({error:"Check the community name, description and visibility."});
 const inviteCode=visibility==="private"?crypto.randomBytes(18).toString("base64url"):null;
 const inviteHash=inviteCode?crypto.createHash("sha256").update(inviteCode).digest("hex"):null;
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  const g=await client.query(
   "INSERT INTO social_groups(name,description,created_by,visibility,invite_code_hash,invite_code_updated_at) VALUES($1,$2,$3,$4,$5,CASE WHEN $5::text IS NULL THEN NULL ELSE NOW() END) RETURNING id,name,description,visibility,created_at",
   [name,description,req.socialUserId,visibility,inviteHash]);
  await client.query("INSERT INTO social_group_members(group_id,user_id,role) VALUES($1,$2,'admin')",[g.rows[0].id,req.socialUserId]);
  await client.query("COMMIT");
  const key=communityRequest(req)?"community":"group";
  return res.status(201).json({[key]:{...g.rows[0],role:"admin",member_count:1},inviteCode});
 }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Community could not be created."})}
 finally{client.release()}
};
router.post("/communities",interactionLimit,requireAuth,createCommunity);
router.post("/groups",interactionLimit,requireAuth,createCommunity);

/* Public discovery lists only public communities; private communities require membership or a valid invitation. */
router.get("/communities/discover",requireAuth,async(req,res)=>{
 const q=typeof req.query.q==="string"?req.query.q.trim().slice(0,60):"";
 try{
  const result=await req.app.locals.db.query(
   `SELECT g.id,g.name,g.description,g.avatar_url,g.visibility,g.created_at,
    (SELECT COUNT(*)::int FROM social_group_members x WHERE x.group_id=g.id) AS member_count,
    (mine.user_id IS NOT NULL) AS is_member
    FROM social_groups g
    LEFT JOIN social_group_members mine ON mine.group_id=g.id AND mine.user_id=$1
    WHERE g.visibility='public' AND ($2='' OR g.name ILIKE '%'||$2||'%' OR g.description ILIKE '%'||$2||'%')
    ORDER BY g.created_at DESC LIMIT 60`,
   [req.socialUserId,q]);
  return res.set("Cache-Control","no-store").json({communities:result.rows});
 }catch{return res.status(503).json({error:"Communities could not be discovered."});}
});

router.post("/communities/:id/join",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  // Lock the group row while checking the invitation and inserting membership.
  // This prevents a public-to-private change or invite rotation racing with a join.
  const exists=await client.query(
   "SELECT g.id,g.visibility,g.invite_code_hash,EXISTS(SELECT 1 FROM social_group_members m WHERE m.group_id=g.id AND m.user_id=$2) AS is_member FROM social_groups g WHERE g.id=$1 FOR UPDATE OF g",
   [req.params.id,req.socialUserId]);
  if(!exists.rowCount){
   await client.query("ROLLBACK");
   return res.status(404).json({error:"Community not found."});
  }
  const community=exists.rows[0];
  if(community.visibility==="private"&&!community.is_member){
   const code=typeof req.body?.inviteCode==="string"?req.body.inviteCode.trim():"";
   if(!code||!community.invite_code_hash){
    await client.query("ROLLBACK");
    return res.status(403).json({error:"A valid invitation code is required."});
   }
   const supplied=crypto.createHash("sha256").update(code).digest();
   const stored=Buffer.from(community.invite_code_hash,"hex");
   if(stored.length!==supplied.length||!crypto.timingSafeEqual(stored,supplied)){
    await client.query("ROLLBACK");
    return res.status(403).json({error:"This invitation code is invalid or has expired."});
   }
  }
  const joined=await client.query(
   "INSERT INTO social_group_members(group_id,user_id,role) VALUES($1,$2,'member') ON CONFLICT(group_id,user_id) DO NOTHING RETURNING user_id",
   [req.params.id,req.socialUserId]);
  await client.query("COMMIT");
  return res.status(joined.rowCount?201:200).json({ok:true,joined:!!joined.rowCount});
 }catch{
  await client.query("ROLLBACK").catch(()=>{});
  return res.status(503).json({error:"Could not join this community."});
 }finally{client.release();}
});

const getCommunity=async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 try{
  const g=await req.app.locals.db.query("SELECT g.id,g.name,g.description,g.avatar_url,g.created_by,g.visibility,g.created_at,g.updated_at,m.role,(SELECT COUNT(*)::int FROM social_group_members WHERE group_id=g.id) AS member_count FROM social_groups g JOIN social_group_members m ON m.group_id=g.id WHERE g.id=$1 AND m.user_id=$2",[req.params.id,req.socialUserId]);
  if(!g.rowCount)return res.status(404).json({error:"Community not found."});
  const members=await req.app.locals.db.query("SELECT u.id,u.username,u.full_name,p.avatar_url,m.role,m.joined_at FROM social_group_members m JOIN users u ON u.id=m.user_id LEFT JOIN user_profiles p ON p.user_id=u.id WHERE m.group_id=$1 AND u.status='active' ORDER BY CASE m.role WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 ELSE 3 END,m.joined_at",[req.params.id]);
  const key=communityRequest(req)?"community":"group";
  return res.set("Cache-Control","no-store").json({[key]:g.rows[0],members:members.rows});
 }catch{return res.status(503).json({error:"Community details are unavailable."});}
};
router.get("/communities/:id",requireAuth,getCommunity);
router.get("/groups/:id",requireAuth,getCommunity);

/* Community content is isolated from the global Social feed and visible only to members. */
router.get("/communities/:id/posts",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const limit=Math.min(30,Math.max(1,Number.parseInt(req.query.limit,10)||20));
 const before=typeof req.query.before==="string"&&uuid(req.query.before)?req.query.before:null;
 try{
  const member=await req.app.locals.db.query("SELECT 1 FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  if(!member.rowCount)return res.status(403).json({error:"Join this community to view its posts."});
  const values=[req.params.id,req.socialUserId,limit];let cursorSql="";
  if(before){values.push(before);cursorSql=" AND p.created_at < (SELECT created_at FROM social_community_posts WHERE id=$4 AND community_id=$1)";}
  const posts=await req.app.locals.db.query(
   `SELECT p.id,p.community_id,p.body,p.media,p.created_at,p.user_id AS author_id,
    u.username,u.full_name,up.avatar_url,
    (SELECT COUNT(*)::int FROM social_community_post_comments c WHERE c.post_id=p.id AND c.status='published') AS comment_count
    FROM social_community_posts p JOIN users u ON u.id=p.user_id
    LEFT JOIN user_profiles up ON up.user_id=u.id
    WHERE p.community_id=$1 AND p.status='published'
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.blocker_id=$2 AND b.blocked_id=p.user_id) OR (b.blocker_id=p.user_id AND b.blocked_id=$2))
    ${cursorSql} ORDER BY p.created_at DESC LIMIT $3`,values);
  return res.set("Cache-Control","no-store").json({posts:posts.rows});
 }catch{return res.status(503).json({error:"Community posts are temporarily unavailable."});}
});
router.post("/communities/:id/posts",postCreateLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const body=typeof req.body?.body==="string"?req.body.body.trim():"";
 const media=req.body?.media===undefined?[]:req.body.media;
 if(body.length>2000||(!body&&(!Array.isArray(media)||!media.length))||!safeMedia(media))
  return res.status(400).json({error:"Check your post text and attachments."});
 try{
  const member=await req.app.locals.db.query("SELECT 1 FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  if(!member.rowCount)return res.status(403).json({error:"Join this community before posting."});
  for(const item of media){
   const owned=await req.app.locals.db.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,item.publicId,item.url,item.type]);
   if(!owned.rowCount)return res.status(403).json({error:"One or more attachments do not belong to this account."});
  }
  const created=await req.app.locals.db.query(
   "INSERT INTO social_community_posts(community_id,user_id,body,media) VALUES($1,$2,$3,$4::jsonb) RETURNING id,community_id,user_id,body,media,created_at",
   [req.params.id,req.socialUserId,body,JSON.stringify(media)]);
  return res.status(201).json({post:created.rows[0]});
 }catch{return res.status(503).json({error:"Your community post could not be published."});}
});
router.post("/communities/:communityId/posts/:postId/comments",commentCreateLimit,requireAuth,async(req,res)=>{
 const {communityId,postId}=req.params,body=typeof req.body?.body==="string"?req.body.body.trim():"";
 if(!uuid(communityId)||!uuid(postId)||!body||body.length>1000)return res.status(400).json({error:"Check your comment."});
 try{
  const created=await req.app.locals.db.query(
   `INSERT INTO social_community_post_comments(post_id,user_id,body)
    SELECT p.id,$3,$4 FROM social_community_posts p
    JOIN social_group_members m ON m.group_id=p.community_id AND m.user_id=$3
    WHERE p.id=$1 AND p.community_id=$2 AND p.status='published'
    RETURNING id,post_id,user_id,body,created_at`,
   [postId,communityId,req.socialUserId,body]);
  return created.rowCount?res.status(201).json({comment:created.rows[0]}):res.status(404).json({error:"Community post not found or unavailable."});
 }catch{return res.status(503).json({error:"Comment could not be published."});}
});
router.get("/communities/:communityId/posts/:postId/comments",requireAuth,async(req,res)=>{
 const {communityId,postId}=req.params;
 if(!uuid(communityId)||!uuid(postId))return res.status(400).json({error:"Invalid community post."});
 try{
  const result=await req.app.locals.db.query(
   `SELECT c.id,c.body,c.created_at,c.user_id AS author_id,u.username,u.full_name,up.avatar_url
    FROM social_community_post_comments c
    JOIN social_community_posts p ON p.id=c.post_id
    JOIN social_group_members m ON m.group_id=p.community_id AND m.user_id=$3
    JOIN users u ON u.id=c.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
    WHERE p.id=$1 AND p.community_id=$2 AND p.status='published' AND c.status='published'
    ORDER BY c.created_at ASC LIMIT 100`,
   [postId,communityId,req.socialUserId]);
  return res.set("Cache-Control","no-store").json({comments:result.rows});
 }catch{return res.status(503).json({error:"Comments are temporarily unavailable."});}
});
router.delete("/communities/:communityId/posts/:postId",requireAuth,async(req,res)=>{
 const {communityId,postId}=req.params;
 if(!uuid(communityId)||!uuid(postId))return res.status(400).json({error:"Invalid community post."});
 try{
  const removed=await req.app.locals.db.query(
   `UPDATE social_community_posts p SET status='removed',updated_at=NOW()
    WHERE p.id=$1 AND p.community_id=$2 AND p.status='published'
    AND (p.user_id=$3 OR EXISTS(SELECT 1 FROM social_group_members m WHERE m.group_id=p.community_id AND m.user_id=$3 AND m.role IN ('admin','moderator')))
    RETURNING p.id`,
   [postId,communityId,req.socialUserId]);
  return removed.rowCount?res.json({ok:true}):res.status(404).json({error:"Post not found or you cannot remove it."});
 }catch{return res.status(503).json({error:"Post could not be removed."});}
});


const updateCommunity=async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const name=typeof req.body?.name==="string"?req.body.name.trim():"";
 const description=typeof req.body?.description==="string"?req.body.description.trim():"";
 const visibility=req.body?.visibility;
 if(name.length<2||name.length>80||description.length>300||(visibility!==undefined&& !["public","private"].includes(visibility)))
  return res.status(400).json({error:"Check the community name, description and visibility."});
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  // Lock the community row so visibility changes and invite generation are serialized.
  const current=await client.query(
   "SELECT g.visibility FROM social_groups g WHERE g.id=$1 AND EXISTS(SELECT 1 FROM social_group_members m WHERE m.group_id=g.id AND m.user_id=$2 AND m.role='admin') FOR UPDATE OF g",
   [req.params.id,req.socialUserId]);
  if(!current.rowCount){
   await client.query("ROLLBACK");
   return res.status(403).json({error:"Only a community admin can edit community information."});
  }
  const inviteCode=visibility==="private"&&current.rows[0].visibility!=="private"?crypto.randomBytes(18).toString("base64url"):null;
  const inviteHash=inviteCode?crypto.createHash("sha256").update(inviteCode).digest("hex"):null;
  const result=await client.query(
   `UPDATE social_groups g SET name=$3,description=$4,
     visibility=COALESCE($5,g.visibility),
     invite_code_hash=CASE WHEN $5='public' THEN NULL WHEN $5='private' AND g.visibility<>'private' THEN $6 ELSE g.invite_code_hash END,
     invite_code_updated_at=CASE WHEN $5='public' THEN NULL WHEN $5='private' AND g.visibility<>'private' THEN NOW() ELSE g.invite_code_updated_at END,
     updated_at=NOW()
    WHERE g.id=$1 AND EXISTS(SELECT 1 FROM social_group_members m WHERE m.group_id=g.id AND m.user_id=$2 AND m.role='admin')
    RETURNING g.id,g.name,g.description,g.avatar_url,g.visibility,g.updated_at`,
   [req.params.id,req.socialUserId,name,description,visibility??null,inviteHash]);
  if(!result.rowCount){
   await client.query("ROLLBACK");
   return res.status(403).json({error:"Only a community admin can edit community information."});
  }
  await client.query("COMMIT");
  const key=communityRequest(req)?"community":"group";
  return res.set("Cache-Control","no-store").json({[key]:result.rows[0],inviteCode});
 }catch{
  await client.query("ROLLBACK").catch(()=>{});
  return res.status(503).json({error:"Community information could not be updated."});
 }finally{client.release();}
};
router.patch("/communities/:id",interactionLimit,requireAuth,updateCommunity);
router.patch("/groups/:id",interactionLimit,requireAuth,updateCommunity);
router.post("/communities/:id/invite",interactionLimit,requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const inviteCode=crypto.randomBytes(18).toString("base64url");
 const inviteHash=crypto.createHash("sha256").update(inviteCode).digest("hex");
 try{
  const result=await req.app.locals.db.query(
   "UPDATE social_groups g SET invite_code_hash=$3,invite_code_updated_at=NOW(),updated_at=NOW() WHERE g.id=$1 AND g.visibility='private' AND EXISTS(SELECT 1 FROM social_group_members m WHERE m.group_id=g.id AND m.user_id=$2 AND m.role='admin') RETURNING g.id",
   [req.params.id,req.socialUserId,inviteHash]);
  if(!result.rowCount)return res.status(404).json({error:"Private community not found or admin access required."});
  return res.set("Cache-Control","no-store").json({inviteCode});
 }catch{return res.status(503).json({error:"Invitation could not be created."});}
});


const addCommunityMember=async(req,res)=>{
 const userId=req.body?.userId;if(!uuid(req.params.id)||!uuid(userId))return res.status(400).json({error:"Choose a valid member."});
 try{
  const role=await req.app.locals.db.query("SELECT role FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  if(!role.rowCount||!["admin","moderator"].includes(role.rows[0].role))return res.status(403).json({error:"Only community admins and moderators can add members."});
  const user=await req.app.locals.db.query("SELECT id FROM users WHERE id=$1 AND status='active'",[userId]);if(!user.rowCount)return res.status(404).json({error:"Account not found."});
  const added=await req.app.locals.db.query("INSERT INTO social_group_members(group_id,user_id,role) VALUES($1,$2,'member') ON CONFLICT(group_id,user_id) DO NOTHING RETURNING user_id",[req.params.id,userId]);
  return res.status(added.rowCount?201:200).json({ok:true,added:!!added.rowCount});
 }catch{return res.status(503).json({error:"Member could not be added."});}
};
router.post("/communities/:id/members",requireAuth,addCommunityMember);
router.post("/groups/:id/members",requireAuth,addCommunityMember);

const updateCommunityMember=async(req,res)=>{
 const role=req.body?.role;if(!uuid(req.params.id)||!uuid(req.params.userId)||!["admin","moderator","member","remove"].includes(role))return res.status(400).json({error:"Invalid member role."});
 try{
  const actor=await req.app.locals.db.query("SELECT role FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  const target=await req.app.locals.db.query("SELECT role FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.params.userId]);
  if(!actor.rowCount||!target.rowCount)return res.status(404).json({error:"Community member not found."});
  const actorRole=actor.rows[0].role,targetRole=target.rows[0].role;
  if(actorRole!=="admin"&&!(role==="remove"&&actorRole==="moderator"&&targetRole==="member"))return res.status(403).json({error:"Only admins can change roles; moderators can remove regular members."});
  if(req.params.userId===req.socialUserId&&role!=="remove")return res.status(400).json({error:"You cannot change your own role."});
  if(role==="remove"&&targetRole!=="member"&&actorRole!=="admin")return res.status(403).json({error:"Moderators can only remove regular members."});
  if(targetRole==="admin"&&role==="remove")return res.status(400).json({error:"Transfer admin role before removing an admin."});
  if(role==="remove")await req.app.locals.db.query("DELETE FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.params.userId]);
  else await req.app.locals.db.query("UPDATE social_group_members SET role=$3 WHERE group_id=$1 AND user_id=$2",[req.params.id,req.params.userId,role]);
  return res.json({ok:true});
 }catch{return res.status(503).json({error:"Community member role could not be changed."});}
};
router.patch("/communities/:id/members/:userId",requireAuth,updateCommunityMember);
router.patch("/groups/:id/members/:userId",requireAuth,updateCommunityMember);

const leaveCommunity=async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid community."});
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  const member=await client.query("SELECT role FROM social_group_members WHERE group_id=$1 AND user_id=$2 FOR UPDATE",[req.params.id,req.socialUserId]);
  if(!member.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Community membership not found."});}
  if(member.rows[0].role==="admin"){await client.query("ROLLBACK");return res.status(409).json({error:"Transfer the admin role before leaving this community."});}
  await client.query("DELETE FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  await client.query("COMMIT");return res.json({ok:true});
 }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Could not leave this community."});}
 finally{client.release()}
};
router.delete("/communities/:id/members/me",requireAuth,leaveCommunity);
router.delete("/groups/:id/members/me",requireAuth,leaveCommunity);
router.delete("/groups/:id/messages/:messageId",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id)||!uuid(req.params.messageId))return res.status(400).json({error:"Invalid group message."});
 try{
  const m=await req.app.locals.db.query(
   `SELECT m.sender_id,gm.role FROM social_group_messages m JOIN social_group_members gm ON gm.group_id=m.group_id AND gm.user_id=$2 WHERE m.id=$1 AND m.group_id=$3`,
   [req.params.messageId,req.socialUserId,req.params.id]);
  if(!m.rowCount)return res.status(404).json({error:"Message not found."});
  if(m.rows[0].sender_id!==req.socialUserId&&!["admin","moderator"].includes(m.rows[0].role))return res.status(403).json({error:"Only admins or moderators can remove another member's message."});
  await req.app.locals.db.query("DELETE FROM social_group_messages WHERE id=$1 AND group_id=$2",[req.params.messageId,req.params.id]);
  return res.json({ok:true});
 }catch{return res.status(503).json({error:"Group message could not be removed."});}
});
router.get("/groups/:id/messages",requireAuth,async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:"Invalid group."});
 const limit=Math.min(100,Math.max(1,Number.parseInt(req.query.limit,10)||50));
 try{
  const member=await req.app.locals.db.query("SELECT 1 FROM social_group_members WHERE group_id=$1 AND user_id=$2",[req.params.id,req.socialUserId]);
  if(!member.rowCount)return res.status(404).json({error:"Group not found."});
  const r=await req.app.locals.db.query("SELECT m.id,m.sender_id,m.body,m.media,m.created_at,u.full_name,u.username,p.avatar_url,gm.role FROM social_group_messages m JOIN users u ON u.id=m.sender_id LEFT JOIN user_profiles p ON p.user_id=u.id LEFT JOIN social_group_members gm ON gm.group_id=m.group_id AND gm.user_id=m.sender_id WHERE m.group_id=$1 ORDER BY m.created_at DESC LIMIT $2",[req.params.id,limit]);
  return res.set("Cache-Control","no-store").json({messages:r.rows.reverse()});
 }catch{return res.status(503).json({error:"Group messages could not be loaded."});}
});
router.post("/groups/:id/messages",messageCreateLimit,requireAuth,async(req,res)=>{
 const body=typeof req.body?.body==="string"?req.body.body.trim():"",media=Array.isArray(req.body?.media)?req.body.media:[];
 if(!uuid(req.params.id)||body.length>2000||(!body&&!media.length)||media.length>4)return res.status(400).json({error:"Write a message or attach up to 4 files."});
 for(const item of media)if(!item||typeof item.publicId!=="string"||typeof item.url!=="string"||typeof item.name!=="string"||!["image","video","raw"].includes(item.type)||item.publicId.length>255||item.url.length>1000||item.name.length>160)return res.status(400).json({error:"One of the attachments is invalid."});
 const client=await req.app.locals.db.connect();
 try{
  await client.query("BEGIN");
  const member=await client.query("SELECT role FROM social_group_members WHERE group_id=$1 AND user_id=$2 FOR UPDATE",[req.params.id,req.socialUserId]);
  if(!member.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Group not found."});}
  if(media.length)for(const item of media){const owned=await client.query("SELECT id FROM media_assets WHERE user_id=$1 AND public_id=$2 AND secure_url=$3 AND resource_type=$4 LIMIT 1",[req.socialUserId,item.publicId,item.url,item.type]);if(!owned.rowCount){await client.query("ROLLBACK");return res.status(403).json({error:"One or more attachments do not belong to this account."});}}
  const r=await client.query("INSERT INTO social_group_messages(group_id,sender_id,body,media) VALUES($1,$2,$3,$4::jsonb) RETURNING id,sender_id,body,media,created_at",[req.params.id,req.socialUserId,body,JSON.stringify(media)]);
  await client.query("UPDATE social_groups SET updated_at=NOW() WHERE id=$1",[req.params.id]);await client.query("COMMIT");
  return res.status(201).json({message:r.rows[0]});
 }catch{await client.query("ROLLBACK").catch(()=>{});return res.status(503).json({error:"Group message could not be sent."});}
 finally{client.release()}
});

module.exports=router;
