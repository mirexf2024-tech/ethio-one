const express = require("express");
const crypto = require("node:crypto");
const security = require("./security");
const { consumeAuthAttempt } = require("./rateLimit");
const { recordSecurityEvent } = require("../admin/audit");
const { sendVerificationEmail, sendVerificationSms } = require("../providers");
const { accessTokenFromRequest, refreshTokenFromRequest, issueBrowserSession, issueCsrfCookie, clearBrowserSession, requireCsrf, parseCookies, isCookieBrowser } = require("./session");

const router = express.Router();
const ACCESS_TTL = 900;
const TERMS_VERSION = "terms-v1";

function ready(req, res, next) {
  const env = req.app.locals.authEnv || process.env;
  if (env.AUTH_ENABLED !== "true" || !req.app.locals.db ||
      !env.AUTH_CHALLENGE_PEPPER || String(env.AUTH_CHALLENGE_PEPPER).length < 32 ||
      !env.ACCESS_TOKEN_SECRET || String(env.ACCESS_TOKEN_SECRET).length < 32) {
    return res.status(503).json({ error: "Authentication is temporarily unavailable." });
  }
  next();
}
function accessToken(user, env, sessionId) {
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url");
  const p = Buffer.from(JSON.stringify({
    sub: user.id, sid: sessionId, username: user.username,
    iat: now, exp: now + ACCESS_TTL
  })).toString("base64url");
  const input = h + "." + p;
  return input + "." + crypto.createHmac("sha256", env.ACCESS_TOKEN_SECRET).update(input).digest("base64url");
}
function readAccessToken(token, env) {
  if (typeof token !== "string" || token.length > 2048 ||
      !env?.ACCESS_TOKEN_SECRET || String(env.ACCESS_TOKEN_SECRET).length < 32) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const expected = crypto.createHmac("sha256", env.ACCESS_TOKEN_SECRET).update(parts[0] + "." + parts[1]).digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const p = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (!/^[0-9a-f-]{36}$/i.test(String(p.sub || "")) ||
        !/^[0-9a-f-]{36}$/i.test(String(p.sid || "")) ||
        !Number.isInteger(p.iat) || p.iat > now + 60 ||
        !Number.isInteger(p.exp) || p.exp <= now || p.exp <= p.iat) return null;
    return p;
  } catch { return null; }
}
function profile(u) {
  return { id:u.id, ethioId:u.ethio_id, fullName:u.full_name, username:u.username, email:u.email, phone:u.phone,
    accountType:u.account_type, status:u.status, emailVerified:!!u.email_verified_at,
    phoneVerified:!!u.phone_verified_at, identityVerificationStatus:u.identity_verification_status || "unverified",
    identityVerificationUpdatedAt:u.identity_verification_updated_at || null, createdAt:u.created_at };
}
function mask(channel, value) {
  return channel === "email" ? value.slice(0,1) + "***@" + value.split("@")[1] : value.slice(0,4) + "*****" + value.slice(-2);
}
async function enforceAuthLimit(req, res, action, identity, limit, windowSeconds) {
  try {
    const env = req.app.locals.authEnv || process.env;
    const result = await consumeAuthAttempt(req.app.locals.db, env, {
      action, identity, ip: req.ip, limit, windowSeconds
    });
    if (result.allowed) return true;
    res.set("Retry-After", String(result.retryAfterSeconds));
    res.status(429).json({ error: "Too many attempts. Please wait and try again." });
    return false;
  } catch {
    res.status(503).json({ error: "Authentication is temporarily unavailable." });
    return false;
  }
}
function sessionDevice(req) {
  const ua = String(req?.get?.("user-agent") || "");
  const hintedModel = String(req?.get?.("x-device-model") || "").trim().replace(/^["']|["']$/g, "");
  let device = "Unknown device";
  let browser = "Unknown browser";
  if (hintedModel) {
    const model = hintedModel.replace(/\s+/g, " ").slice(0, 80);
    device = /^(SM-|Samsung)/i.test(model) ? "Samsung " + model.replace(/^Samsung\s*/i, "") : model;
  }
  const android = ua.match(/Android\s[\d.]+;\s*([^;)]+?)(?:\s+Build\/[^;)]+)?[;)]/i);
  if (device === "Unknown device") {
    if (android?.[1]) {
      const model = android[1].trim().replace(/\s+/g, " ").slice(0, 80);
      device = /^(SM-|Samsung)/i.test(model) ? "Samsung " + model.replace(/^Samsung\s*/i, "") : model;
    } else if (/iPhone/i.test(ua)) device = "Apple iPhone";
    else if (/iPad/i.test(ua)) device = "Apple iPad";
    else if (/Windows NT/i.test(ua)) device = "Windows PC";
    else if (/Macintosh|Mac OS X/i.test(ua)) device = "Mac";
    else if (/Linux/i.test(ua)) device = "Linux device";
  }
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/CriOS\//i.test(ua)) browser = "Chrome (iOS)";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  return { device, browser };
}
async function newSession(db, user, env, req) {
  const refreshToken = security.createOpaqueToken(48);
  const digest = security.digestToken(refreshToken);
  const created = await db.query(
    "INSERT INTO auth_sessions (user_id, family_id, refresh_token_digest, expires_at, device_label, browser_label) VALUES ($1, gen_random_uuid(), $2, NOW() + INTERVAL '30 days', $3, $4) RETURNING id",
    [user.id, digest, sessionDevice(req).device, sessionDevice(req).browser]
  );
  return {
    accessToken: accessToken(user, env, created.rows[0].id),
    refreshToken, tokenType: "Bearer", expiresIn: ACCESS_TTL
  };
}

router.use(ready);
router.use(requireCsrf);

router.get("/csrf", (req, res) => {
  const csrfToken = issueCsrfCookie(req, res);
  if (!csrfToken) return res.status(404).json({ error: "Not found." });
  return res.json({ csrfToken });
});

router.post("/register", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  try {
    const email=typeof b.email==="string" && b.email.trim() ? security.normalizeEmail(b.email) : null;
    const phone=typeof b.phone==="string" && b.phone.trim() ? security.normalizePhone(b.phone) : null;
    const country=typeof b.country==="string"?b.country.trim():"";
    const locale=["om","am","en"].includes(b.locale)?b.locale:null;
    if (!email && !phone) return res.status(400).json({error:"Provide at least one verified contact method: email or phone."});
    if (!country || country.length>80 || !locale) return res.status(400).json({error:"Choose your country and preferred language."});
    if (typeof b.fullName!=="string" || b.fullName.trim().length<2 || b.fullName.trim().length>120 ||
        typeof b.username!=="string" || !/^[a-zA-Z0-9_]{3,30}$/.test(b.username) || b.termsAccepted!==true) {
      return res.status(400).json({error:"Please check the required registration details."});
    }
    const channel=b.channel;
    if (!["email","sms"].includes(channel) || (channel === "email" && !email) || (channel === "sms" && !phone)) {
      return res.status(400).json({error:"Choose a verification method you provided."});
    }
    if (!await enforceAuthLimit(req,res,"register",[email||"",phone||""].join("|"),5,900)) return;
    const passwordHash=await security.hashPassword(b.password);
    const code=security.createOtp();
    const c=await db.connect();
    let user;
    try {
      await c.query("BEGIN");
      const inserted=await c.query(
        "WITH identity AS (SELECT gen_random_uuid() AS id) INSERT INTO users (id,ethio_id,full_name,username,email,phone,password_hash,account_type,status,terms_accepted_at,terms_version) SELECT id,'E1-' || UPPER(SUBSTRING(REPLACE(id::text,'-','') FROM 1 FOR 12)),$1,$2,$3,$4,$5,'member','pending_verification',NOW(),$6 FROM identity RETURNING id,ethio_id,full_name,username,email,phone",
        [b.fullName.trim(),b.username.trim().toLowerCase(),email,phone,passwordHash,TERMS_VERSION]);
      user=inserted.rows[0];
      await c.query("INSERT INTO user_profiles (user_id,country,locale) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET country=EXCLUDED.country,locale=EXCLUDED.locale,updated_at=NOW()",[user.id,country,locale]);
      await c.query("INSERT INTO user_roles (user_id,role_key) VALUES ($1,'member') ON CONFLICT DO NOTHING",[user.id]);
      await c.query("INSERT INTO auth_challenges (user_id,channel,purpose,code_digest,expires_at) VALUES ($1,$2,'verify_contact',$3,NOW()+INTERVAL '5 minutes')",
        [user.id,channel,security.digestChallenge(code,env.AUTH_CHALLENGE_PEPPER)]);
      await c.query("COMMIT");
    } catch(e) {
      await c.query("ROLLBACK").catch(()=>{});
      if(e.code==="23505") return res.status(409).json({error:"An account with these details already exists."});
      throw e;
    } finally { c.release(); }
    try {
      if (channel === "sms") await sendVerificationSms({to:phone,code,expiresMinutes:5});
      else await sendVerificationEmail({to:email,code,expiresMinutes:5});
    } catch (mailError) {
      console.error(channel === "sms" ? "Verification SMS delivery failed:" : "Verification email delivery failed:", {
        name: mailError?.name || "Error",
        code: mailError?.code || null,
        responseCode: mailError?.responseCode || null
      });
      await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND purpose='verify_contact' AND consumed_at IS NULL",[user.id]).catch(()=>{});
      return res.status(503).json({error:"We could not send the verification code. Please try again later.",userId:user.id,channel});
    }
    const destination=channel==="email"?email:phone;
    return res.status(201).json({ok:true,status:"pending_verification",userId:user.id,channel,destination:mask(channel,destination),expiresIn:300});
  } catch(e) {
    if(e instanceof TypeError) return res.status(400).json({error:e.message});
    return res.status(503).json({error:"Registration is temporarily unavailable."});
  }
});

router.post("/verify", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  if(typeof b.userId!=="string" || !/^[0-9a-f-]{36}$/i.test(b.userId) || !["email","sms"].includes(b.channel) || !/^\d{6}$/.test(String(b.code||""))) {
    return res.status(400).json({error:"Invalid verification request."});
  }
  if (!await enforceAuthLimit(req,res,"verify",b.userId+":"+b.channel,5,900)) return;
  const c=await db.connect();
  try {
    await c.query("BEGIN");
    const found=await c.query("SELECT id,code_digest,expires_at,failed_attempts,max_attempts FROM auth_challenges WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE",[b.userId,b.channel]);
    const ch=found.rows[0];
    if(!ch || new Date(ch.expires_at)<=new Date() || ch.failed_attempts>=ch.max_attempts) {
      await c.query("ROLLBACK");
      await recordSecurityEvent(req, { type: "otp_expired", severity: "warning", userId: b.userId, metadata: { channel: b.channel, reason: "missing_expired_or_locked" } });
      return res.status(400).json({error:"The code is invalid or expired. Request a new one."});
    }
    const actual=Buffer.from(security.digestChallenge(b.code,env.AUTH_CHALLENGE_PEPPER),"hex");
    const expected=Buffer.from(ch.code_digest,"hex");
    if(actual.length!==expected.length || !crypto.timingSafeEqual(actual,expected)) {
      await c.query("UPDATE auth_challenges SET failed_attempts=failed_attempts+1 WHERE id=$1",[ch.id]);
      await c.query("COMMIT");
      await recordSecurityEvent(req, { type: "otp_invalid", severity: "warning", userId: b.userId, metadata: { channel: b.channel, reason: "incorrect_code" } });
      return res.status(400).json({error:"The code is invalid or expired. Request a new one."});
    }
    await c.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE id=$1",[ch.id]);
    const col=b.channel==="email"?"email_verified_at":"phone_verified_at";
    const updated=await c.query("UPDATE users SET "+col+"=NOW(),status='active',updated_at=NOW() WHERE id=$1 AND status IN ('pending_verification','active') RETURNING id,ethio_id,full_name,username,email,phone,account_type,status,email_verified_at,phone_verified_at,identity_verification_status,identity_verification_updated_at,created_at",[b.userId]);
    if(!updated.rows[0]) { await c.query("ROLLBACK"); return res.status(400).json({error:"This account cannot be verified."}); }
    const adminEmail=String(env.ADMIN_EMAIL||"").trim().toLowerCase();
    if(b.channel==="email" && adminEmail && String(updated.rows[0].email||"").toLowerCase()===adminEmail) {
      await c.query("INSERT INTO user_roles (user_id,role_key) VALUES ($1,'super_admin') ON CONFLICT DO NOTHING",[updated.rows[0].id]);
    }
    await c.query("COMMIT");
    const session=await newSession(db,updated.rows[0],env,req);
    return res.json({ok:true,user:profile(updated.rows[0]),...issueBrowserSession(req,res,session)});
  } catch {
    await c.query("ROLLBACK").catch(()=>{});
    return res.status(503).json({error:"Verification is temporarily unavailable."});
  } finally { c.release(); }
});

router.post("/login", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  if(typeof b.identity!=="string" || typeof b.password!=="string" || !b.identity.trim() || !b.password) return res.status(400).json({error:"Enter your Ethio ID and password."});
  if (!await enforceAuthLimit(req,res,"login",b.identity.trim().toLowerCase(),8,900)) return;
  try {
    const value=b.identity.trim();
    let result;
    if(value.includes("@")) {
      result=await db.query("SELECT * FROM users WHERE lower(email)=lower($1) AND email_verified_at IS NOT NULL LIMIT 1",[security.normalizeEmail(value)]);
    } else {
      // Resolve exact Ethio ID / username before phone fallback to avoid numeric collisions.
      let phone=null;
      if(/^[+0-9()\s-]+$/.test(value)) { try { phone=security.normalizePhone(value); } catch {} }
      result=await db.query(
        "SELECT * FROM users WHERE lower(ethio_id)=lower($1) OR lower(username)=lower($1) OR ($2::text IS NOT NULL AND phone=$2 AND phone_verified_at IS NOT NULL) ORDER BY CASE WHEN lower(ethio_id)=lower($1) THEN 0 WHEN lower(username)=lower($1) THEN 1 ELSE 2 END LIMIT 1",
        [value,phone]
      );
    }
    const user=result.rows[0];
    const valid=user ? await security.verifyPassword(b.password,user.password_hash) : false;
    if(!user || !valid) {
      await recordSecurityEvent(req, { type: "login_failed", severity: "warning", userId: user?.id || null, metadata: { reason: "invalid_credentials", route: "/auth/login" } });
      return res.status(401).json({error:"The sign-in details are incorrect."});
    }
    if(user.status==="pending_verification") {
      const pending=await db.query(
        "SELECT channel FROM auth_challenges WHERE user_id=$1 AND purpose='verify_contact' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1",
        [user.id]
      );
      const channel=pending.rows[0]?.channel || (user.phone ? "sms" : "email");
      return res.status(403).json({error:"Verify your email or phone before signing in.",status:"pending_verification",userId:user.id,channel});
    }
    if(user.status!=="active") return res.status(403).json({error:"This account cannot sign in yet."});
    return res.json({ok:true,user:profile(user),...issueBrowserSession(req,res,await newSession(db,user,env,req))});
  } catch(e) {
    if(e instanceof TypeError) return res.status(401).json({error:"The sign-in details are incorrect."});
    return res.status(503).json({error:"Sign-in is temporarily unavailable."});
  }
});

async function authenticatedPayload(req, db, env) {
  const token = accessTokenFromRequest(req);
  const payload = token && readAccessToken(token, env);
  if (!payload) return null;
  const result = await db.query(
    "SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id " +
    "WHERE s.id=$1 AND s.user_id=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW() AND u.status='active' LIMIT 1",
    [payload.sid, payload.sub]
  );
  return result.rows.length ? payload : null;
}


// ETHIO ID recovery codes: only keyed digests are stored; plaintext is returned once.
function recoveryCodeDigest(userId, code, pepper) {
  return crypto.createHmac("sha256", pepper).update(userId + ":" + code).digest("hex");
}

router.get("/recovery-codes", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  try {
    const payload = await authenticatedPayload(req, req.app.locals.db, env);
    if (!payload) return res.status(401).json({ error: "Please sign in again." });
    const result = await req.app.locals.db.query(
      "SELECT COUNT(*)::int AS remaining FROM user_recovery_codes WHERE user_id=$1 AND used_at IS NULL",
      [payload.sub]
    );
    return res.json({ remaining: result.rows[0]?.remaining || 0 });
  } catch {
    return res.status(503).json({ error: "Recovery code status is temporarily unavailable." });
  }
});

router.post("/recovery-codes/generate", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const db = req.app.locals.db;
  const payload = await authenticatedPayload(req, db, env).catch(() => null);
  if (!payload) return res.status(401).json({ error: "Please sign in again." });
  if (!env.AUTH_CHALLENGE_PEPPER || String(env.AUTH_CHALLENGE_PEPPER).length < 32) {
    return res.status(503).json({ error: "Recovery codes are temporarily unavailable." });
  }
  const codes = Array.from({ length: 10 }, () => {
    const raw = crypto.randomBytes(10).toString("hex").toUpperCase();
    return raw.match(/.{1,5}/g).join("-");
  });
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM users WHERE id=$1 AND status='active' FOR UPDATE", [payload.sub]);
    await client.query("UPDATE user_recovery_codes SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL", [payload.sub]);
    for (const code of codes) {
      const compact = code.replace(/-/g, "");
      await client.query(
        "INSERT INTO user_recovery_codes (user_id,code_digest) VALUES ($1,$2)",
        [payload.sub, recoveryCodeDigest(payload.sub, compact, env.AUTH_CHALLENGE_PEPPER)]
      );
    }
    await client.query("COMMIT");
    return res.status(201).json({ ok: true, codes, remaining: codes.length, warning: "Save these codes now. They will not be shown again." });
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return res.status(503).json({ error: "Recovery codes could not be generated." });
  } finally {
    client.release();
  }
});

// A single unused recovery code can reset the password and revoke every active session.
router.post("/password/recover", async (req, res) => {
  const db = req.app.locals.db, env = req.app.locals.authEnv || process.env, b = req.body || {};
  const identity = typeof b.identity === "string" ? b.identity.trim().toLowerCase() : "";
  const compact = typeof b.recoveryCode === "string" ? b.recoveryCode.replace(/-/g, "").toUpperCase() : "";
  if (!identity || identity.length > 120 || !/^[A-F0-9]{20}$/.test(compact)) {
    return res.status(400).json({ error: "Recovery details are invalid." });
  }
  if (typeof b.confirmNewPassword !== "string" || b.newPassword !== b.confirmNewPassword) {
    return res.status(400).json({ error: "The new password confirmation does not match." });
  }
  try { security.validatePassword(b.newPassword); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  if (!await enforceAuthLimit(req, res, "password_recover", identity, 5, 900)) return;
  if (!env.AUTH_CHALLENGE_PEPPER || String(env.AUTH_CHALLENGE_PEPPER).length < 32) {
    return res.status(503).json({ error: "Account recovery is temporarily unavailable." });
  }
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT id FROM users WHERE status='active' AND (lower(ethio_id)=lower($1) OR lower(username)=lower($1)) LIMIT 1 FOR UPDATE",
      [identity]
    );
    const user = found.rows[0];
    if (!user) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "The recovery code is invalid or already used." });
    }
    const digest = recoveryCodeDigest(user.id, compact, env.AUTH_CHALLENGE_PEPPER);
    const codeResult = await client.query(
      "SELECT id FROM user_recovery_codes WHERE user_id=$1 AND code_digest=$2 AND used_at IS NULL FOR UPDATE",
      [user.id, digest]
    );
    if (!codeResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "The recovery code is invalid or already used." });
    }
    const passwordHash = await security.hashPassword(b.newPassword);
    await client.query("UPDATE users SET password_hash=$2,updated_at=NOW() WHERE id=$1", [user.id, passwordHash]);
    await client.query("UPDATE user_recovery_codes SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL", [user.id]);
    await client.query("UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL", [user.id]);
    await client.query("COMMIT");
    return res.json({ ok: true, message: "Password updated. All sessions were signed out; sign in again and generate new recovery codes." });
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return res.status(503).json({ error: "Account recovery is temporarily unavailable." });
  } finally {
    client.release();
  }
});


router.get("/sessions", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  try {
    const payload = await authenticatedPayload(req, req.app.locals.db, env);
    if (!payload) return res.status(401).json({ error: "Please sign in again." });
    const currentDevice = sessionDevice(req);
    if (currentDevice.device !== "Unknown device" && currentDevice.device !== "Linux device") {
      await req.app.locals.db.query(
        "UPDATE auth_sessions SET device_label=$1,browser_label=$2 WHERE id=$3 AND user_id=$4 AND revoked_at IS NULL",
        [currentDevice.device, currentDevice.browser, payload.sid, payload.sub]
      );
    }
    const result = await req.app.locals.db.query(
      "SELECT id,created_at,last_used_at,expires_at,revoked_at,device_label,browser_label FROM auth_sessions " +
      "WHERE user_id=$1 AND revoked_at IS NULL AND expires_at>NOW() ORDER BY created_at DESC LIMIT 30",
      [payload.sub]
    );
    return res.json({ sessions: result.rows.map(row => ({
      id: row.id, createdAt: row.created_at, lastUsedAt: row.last_used_at,
      expiresAt: row.expires_at, device: row.device_label || 'Unknown device', browser: row.browser_label || 'Unknown browser', current: row.id === payload.sid
    })) });
  } catch {
    return res.status(503).json({ error: "Session list is temporarily unavailable." });
  }
});

router.delete("/sessions/:sessionId", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const sessionId = req.params.sessionId;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId || "")) return res.status(400).json({ error: "Invalid session." });
  try {
    const payload = await authenticatedPayload(req, req.app.locals.db, env);
    if (!payload) return res.status(401).json({ error: "Please sign in again." });
    const result = await req.app.locals.db.query(
      "UPDATE auth_sessions SET revoked_at=NOW() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id",
      [sessionId, payload.sub]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Session not found." });
    return res.json({ ok: true, revokedCurrent: sessionId === payload.sid });
  } catch {
    return res.status(503).json({ error: "Session could not be revoked." });
  }
});

router.post("/sessions/revoke-others", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  try {
    const payload = await authenticatedPayload(req, req.app.locals.db, env);
    if (!payload) return res.status(401).json({ error: "Please sign in again." });
    const result = await req.app.locals.db.query(
      "UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL RETURNING id",
      [payload.sub, payload.sid]
    );
    return res.json({ ok: true, revokedCount: result.rowCount });
  } catch {
    return res.status(503).json({ error: "Other sessions could not be revoked." });
  }
});

router.get("/me", async (req,res) => {
  const env=req.app.locals.authEnv||process.env;
  try {
    const payload=await authenticatedPayload(req,req.app.locals.db,env);
    if(!payload) return res.status(401).json({error:"Please sign in again."});
    const result=await req.app.locals.db.query("SELECT id,ethio_id,full_name,username,email,phone,account_type,status,email_verified_at,phone_verified_at,identity_verification_status,identity_verification_updated_at,created_at FROM users WHERE id=$1 AND status='active'",[payload.sub]);
    if(!result.rows[0]) return res.status(401).json({error:"Please sign in again."});
    return res.json({user:profile(result.rows[0])});
  } catch { return res.status(503).json({error:"Profile is temporarily unavailable."}); }
});


/**
 * Authenticated secondary-contact verification.
 * The contact value is read only from the signed-in user's database record;
 * clients cannot choose or overwrite the destination in these endpoints.
 */
router.post("/contacts/verification/start", async (req, res) => {
  const db = req.app.locals.db, env = req.app.locals.authEnv || process.env;
  const payload = await authenticatedPayload(req, db, env);
  const channel = req.body?.channel;
  if (!payload) return res.status(401).json({ error: "Please sign in again." });
  if (!["email", "sms"].includes(channel)) return res.status(400).json({ error: "Choose email or SMS." });
  if (!await enforceAuthLimit(req, res, "contact_start", payload.sub + ":" + channel, 3, 900)) return;

  const column = channel === "email" ? "email" : "phone";
  const verifiedColumn = channel === "email" ? "email_verified_at" : "phone_verified_at";
  const c = await db.connect();
  let destination;
  let challengeId;
  const code = security.createOtp();
  try {
    await c.query("BEGIN");
    const found = await c.query(
      "SELECT id," + column + " AS destination," + verifiedColumn + " AS verified_at,status FROM users WHERE id=$1 FOR UPDATE",
      [payload.sub]
    );
    const user = found.rows[0];
    if (!user || user.status !== "active") {
      await c.query("ROLLBACK");
      return res.status(401).json({ error: "Please sign in again." });
    }
    if (!user.destination) {
      await c.query("ROLLBACK");
      return res.status(400).json({ error: "No contact method is saved for this channel." });
    }
    if (user.verified_at) {
      await c.query("ROLLBACK");
      return res.status(409).json({ error: "This contact method is already verified." });
    }
    const recent = await c.query(
      "SELECT last_sent_at FROM auth_challenges WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' ORDER BY created_at DESC LIMIT 1",
      [user.id, channel]
    );
    if (recent.rows[0] && Date.now() - new Date(recent.rows[0].last_sent_at).getTime() < 60000) {
      await c.query("ROLLBACK");
      return res.status(429).json({ error: "Please wait before requesting another code." });
    }
    await c.query(
      "UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' AND consumed_at IS NULL",
      [user.id, channel]
    );
    const created = await c.query(
      "INSERT INTO auth_challenges (user_id,channel,purpose,code_digest,expires_at) VALUES ($1,$2,'verify_contact',$3,NOW()+INTERVAL '5 minutes') RETURNING id",
      [user.id, channel, security.digestChallenge(code, env.AUTH_CHALLENGE_PEPPER)]
    );
    challengeId = created.rows[0].id;
    destination = user.destination;
    await c.query("COMMIT");
  } catch {
    await c.query("ROLLBACK").catch(() => {});
    return res.status(503).json({ error: "Verification is temporarily unavailable." });
  } finally {
    c.release();
  }

  try {
    if (channel === "sms") await sendVerificationSms({ to: destination, code, expiresMinutes: 5 });
    else await sendVerificationEmail({ to: destination, code, expiresMinutes: 5 });
  } catch (deliveryError) {
    console.error(channel === "sms" ? "Secondary phone verification delivery failed:" : "Secondary email verification delivery failed:", {
      name: deliveryError?.name || "Error",
      code: deliveryError?.code || null,
      responseCode: deliveryError?.responseCode || null
    });
    await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE id=$1 AND consumed_at IS NULL", [challengeId]).catch(() => {});
    return res.status(503).json({ error: "We could not send the verification code. Please try again later." });
  }

  return res.json({ ok: true, channel, destination: mask(channel, destination), expiresIn: 300 });
});

router.post("/contacts/verification/confirm", async (req, res) => {
  const db = req.app.locals.db, env = req.app.locals.authEnv || process.env;
  const payload = await authenticatedPayload(req, db, env);
  const channel = req.body?.channel;
  const code = String(req.body?.code || "");
  if (!payload) return res.status(401).json({ error: "Please sign in again." });
  if (!["email", "sms"].includes(channel) || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: "Enter a valid six-digit verification code." });
  }
  if (!await enforceAuthLimit(req, res, "contact_confirm", payload.sub + ":" + channel, 5, 900)) return;

  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const found = await c.query(
      "SELECT ch.id,ch.code_digest,ch.expires_at,ch.failed_attempts,ch.max_attempts,u.status,u.email_verified_at,u.phone_verified_at " +
      "FROM auth_challenges ch JOIN users u ON u.id=ch.user_id " +
      "WHERE ch.user_id=$1 AND ch.channel=$2 AND ch.purpose='verify_contact' AND ch.consumed_at IS NULL " +
      "ORDER BY ch.created_at DESC LIMIT 1 FOR UPDATE OF ch",
      [payload.sub, channel]
    );
    const challenge = found.rows[0];
    if (!challenge || challenge.status !== "active" ||
        new Date(challenge.expires_at) <= new Date() ||
        challenge.failed_attempts >= challenge.max_attempts) {
      await c.query("ROLLBACK");
      return res.status(400).json({ error: "The code is invalid or expired. Request a new one." });
    }
    const verifiedAt = channel === "email" ? challenge.email_verified_at : challenge.phone_verified_at;
    if (verifiedAt) {
      await c.query("ROLLBACK");
      return res.status(409).json({ error: "This contact method is already verified." });
    }
    const actual = Buffer.from(security.digestChallenge(code, env.AUTH_CHALLENGE_PEPPER), "hex");
    const expected = Buffer.from(challenge.code_digest, "hex");
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
      await c.query("UPDATE auth_challenges SET failed_attempts=failed_attempts+1 WHERE id=$1", [challenge.id]);
      await c.query("COMMIT");
      await recordSecurityEvent(req, { type: "otp_invalid", severity: "warning", userId: payload.sub, metadata: { channel, purpose: "secondary_contact" } });
      return res.status(400).json({ error: "The code is invalid or expired. Request a new one." });
    }
    await c.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE id=$1", [challenge.id]);
    const verifiedColumn = channel === "email" ? "email_verified_at" : "phone_verified_at";
    await c.query("UPDATE users SET " + verifiedColumn + "=NOW(),updated_at=NOW() WHERE id=$1 AND status='active'", [payload.sub]);
    await c.query("COMMIT");
    await recordSecurityEvent(req, { type: "contact_verified", severity: "info", userId: payload.sub, metadata: { channel, purpose: "secondary_contact" } });
    return res.json({ ok: true, channel, verified: true });
  } catch {
    await c.query("ROLLBACK").catch(() => {});
    return res.status(503).json({ error: "Verification is temporarily unavailable." });
  } finally {
    c.release();
  }
});

router.post("/refresh", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env;
  let digest;
  try { digest=security.digestToken(refreshTokenFromRequest(req)); }
  catch { return res.status(401).json({error:"Session expired. Sign in again."}); }
  const c=await db.connect();
  try {
    await c.query("BEGIN");
    const found=await c.query(
      "SELECT s.id,s.user_id,s.family_id,s.expires_at,s.revoked_at,s.replaced_by_digest,u.username,u.status FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.refresh_token_digest=$1 FOR UPDATE OF s",
      [digest]);
    const session=found.rows[0];
    if(!session) { await c.query("ROLLBACK"); return res.status(401).json({error:"Session expired. Sign in again."}); }
    if(session.revoked_at || session.replaced_by_digest) {
      await c.query("UPDATE auth_sessions SET revoked_at=COALESCE(revoked_at,NOW()) WHERE family_id=$1",[session.family_id]);
      await c.query("COMMIT");
      await recordSecurityEvent(req, { type: "refresh_reuse", severity: "high", userId: session.user_id, metadata: { reason: "rotated_token_reuse", route: "/auth/refresh" } });
      return res.status(401).json({error:"Session expired. Sign in again."});
    }
    if(new Date(session.expires_at)<=new Date() || session.status!=="active") {
      await c.query("UPDATE auth_sessions SET revoked_at=NOW() WHERE id=$1",[session.id]);
      await c.query("COMMIT");
      return res.status(401).json({error:"Session expired. Sign in again."});
    }
    const nextToken=security.createOpaqueToken(48), nextDigest=security.digestToken(nextToken);
    await c.query("UPDATE auth_sessions SET revoked_at=NOW(),replaced_by_digest=$2,last_used_at=NOW() WHERE id=$1",[session.id,nextDigest]);
    const nextSession = await c.query(
      "INSERT INTO auth_sessions (user_id,family_id,refresh_token_digest,expires_at,device_label,browser_label) VALUES ($1,$2,$3,NOW()+INTERVAL '30 days',$4,$5) RETURNING id",
      [session.user_id,session.family_id,nextDigest,sessionDevice(req).device,sessionDevice(req).browser]
    );
    await c.query("COMMIT");
    return res.json(issueBrowserSession(req,res,{
      accessToken: accessToken({id:session.user_id,username:session.username},env,nextSession.rows[0].id),
      refreshToken:nextToken,tokenType:"Bearer",expiresIn:ACCESS_TTL
    }));
  } catch {
    await c.query("ROLLBACK").catch(()=>{});
    return res.status(503).json({error:"Session refresh is temporarily unavailable."});
  } finally { c.release(); }
});

router.post("/logout", async (req,res) => {
  try {
    const digest=security.digestToken(refreshTokenFromRequest(req));
    await req.app.locals.db.query("UPDATE auth_sessions SET revoked_at=NOW() WHERE refresh_token_digest=$1 AND revoked_at IS NULL",[digest]);
  } catch {}
  if (isCookieBrowser(req)) clearBrowserSession(res);
  return res.json({ok:true});
});


router.post("/verification/resend", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  if(typeof b.userId!=="string" || !/^[0-9a-f-]{36}$/i.test(b.userId) || !["email","sms"].includes(b.channel)) {
    return res.status(400).json({error:"Invalid verification request."});
  }
  if (!await enforceAuthLimit(req,res,"resend",b.userId+":"+b.channel,3,900)) return;
  try {
    const col=b.channel==="email"?"email":"phone";
    const verified=b.channel==="email"?"email_verified_at":"phone_verified_at";
    const found=await db.query("SELECT id,"+col+" AS destination,"+verified+" AS verified_at,status FROM users WHERE id=$1",[b.userId]);
    const user=found.rows[0];
    if(!user || !user.destination || user.verified_at || user.status!=="pending_verification") {
      return res.status(400).json({error:"A new verification code cannot be sent for this account."});
    }
    const recent=await db.query("SELECT last_sent_at FROM auth_challenges WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' ORDER BY created_at DESC LIMIT 1",[user.id,b.channel]);
    if(recent.rows[0] && Date.now()-new Date(recent.rows[0].last_sent_at).getTime()<60000) {
      return res.status(429).json({error:"Please wait before requesting another code."});
    }
    const code=security.createOtp();
    await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' AND consumed_at IS NULL",[user.id,b.channel]);
    await db.query("INSERT INTO auth_challenges (user_id,channel,purpose,code_digest,expires_at) VALUES ($1,$2,'verify_contact',$3,NOW()+INTERVAL '5 minutes')",
      [user.id,b.channel,security.digestChallenge(code,env.AUTH_CHALLENGE_PEPPER)]);
    try {
      if (b.channel === "sms") await sendVerificationSms({to:user.destination,code,expiresMinutes:5});
      else await sendVerificationEmail({to:user.destination,code,expiresMinutes:5});
    } catch (mailError) {
      console.error(b.channel === "sms" ? "Verification SMS resend failed:" : "Verification email resend failed:", {
        name: mailError?.name || "Error",
        code: mailError?.code || null,
        responseCode: mailError?.responseCode || null
      });
      await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND channel=$2 AND purpose='verify_contact' AND consumed_at IS NULL",[user.id,b.channel]).catch(()=>{});
      return res.status(503).json({error:"We could not send the verification code. Please try again later."});
    }
    return res.json({ok:true,channel:b.channel,destination:mask(b.channel,user.destination),expiresIn:300});
  } catch {
    return res.status(503).json({error:"Verification is temporarily unavailable."});
  }
});

router.post("/password/forgot", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  if(typeof b.channel!=="string" || !["email","sms"].includes(b.channel) || typeof b.destination!=="string") {
    return res.status(400).json({error:"Choose a valid recovery channel and provide its destination."});
  }
  try {
    let destination;
    try { destination=b.channel==="email"?security.normalizeEmail(b.destination):security.normalizePhone(b.destination); }
    catch { return res.json({ok:true,message:"If the account exists, a reset code will be sent."}); }
    if (!await enforceAuthLimit(req,res,"password_forgot",b.channel+":"+destination,3,900)) return;
    const col=b.channel==="email"?"email":"phone";
    const verifiedCol=b.channel==="email"?"email_verified_at":"phone_verified_at";
    const found=await db.query("SELECT id,status,"+col+" AS destination FROM users WHERE "+col+"=$1 AND "+verifiedCol+" IS NOT NULL LIMIT 1",[destination]);
    const user=found.rows[0];
    if(user && user.status==="active") {
      const recent=await db.query("SELECT last_sent_at FROM auth_challenges WHERE user_id=$1 AND channel=$2 AND purpose='password_reset' ORDER BY created_at DESC LIMIT 1",[user.id,b.channel]);
      if(!recent.rows[0] || Date.now()-new Date(recent.rows[0].last_sent_at).getTime()>=60000) {
        const code=security.createOtp();
        await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND channel=$2 AND purpose='password_reset' AND consumed_at IS NULL",[user.id,b.channel]);
        await db.query("INSERT INTO auth_challenges (user_id,channel,purpose,code_digest,expires_at) VALUES ($1,$2,'password_reset',$3,NOW()+INTERVAL '5 minutes')",
          [user.id,b.channel,security.digestChallenge(code,env.AUTH_CHALLENGE_PEPPER)]);
        try {
          if (b.channel === "sms") await sendVerificationSms({to:destination,code,expiresMinutes:5});
          else await sendVerificationEmail({to:destination,code,expiresMinutes:5});
        } catch {
          await db.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE user_id=$1 AND channel=$2 AND purpose='password_reset' AND consumed_at IS NULL",[user.id,b.channel]).catch(()=>{});
        }
      }
    }
    return res.json({ok:true,message:"If the account exists, a reset code will be sent."});
  } catch {
    return res.json({ok:true,message:"If the account exists, a reset code will be sent."});
  }
});

router.post("/password/reset", async (req,res) => {
  const db=req.app.locals.db, env=req.app.locals.authEnv||process.env, b=req.body||{};
  if(typeof b.destination!=="string" || !["email","sms"].includes(b.channel) || !/^\d{6}$/.test(String(b.code||""))) {
    return res.status(400).json({error:"Invalid password reset request."});
  }
  try { security.validatePassword(b.newPassword); }
  catch(e) { return res.status(400).json({error:e.message}); }
  let destination;
  try { destination=b.channel==="email"?security.normalizeEmail(b.destination):security.normalizePhone(b.destination); }
  catch { return res.status(400).json({error:"The code is invalid or expired."}); }
  if (!await enforceAuthLimit(req,res,"password_reset",b.channel+":"+destination,5,900)) return;
  const c=await db.connect();
  try {
    await c.query("BEGIN");
    const col=b.channel==="email"?"email":"phone";
    const verifiedCol=b.channel==="email"?"email_verified_at":"phone_verified_at";
    const found=await c.query("SELECT u.id,ch.id AS challenge_id,ch.code_digest,ch.expires_at,ch.failed_attempts,ch.max_attempts FROM users u JOIN auth_challenges ch ON ch.user_id=u.id WHERE u."+col+"=$1 AND u."+verifiedCol+" IS NOT NULL AND u.status='active' AND ch.channel=$2 AND ch.purpose='password_reset' AND ch.consumed_at IS NULL ORDER BY ch.created_at DESC LIMIT 1 FOR UPDATE OF ch",
      [destination,b.channel]);
    const challenge=found.rows[0];
    if(!challenge || new Date(challenge.expires_at)<=new Date() || challenge.failed_attempts>=challenge.max_attempts) {
      await c.query("ROLLBACK"); return res.status(400).json({error:"The code is invalid or expired."});
    }
    const actual=Buffer.from(security.digestChallenge(b.code,env.AUTH_CHALLENGE_PEPPER),"hex");
    const expected=Buffer.from(challenge.code_digest,"hex");
    if(actual.length!==expected.length || !crypto.timingSafeEqual(actual,expected)) {
      await c.query("UPDATE auth_challenges SET failed_attempts=failed_attempts+1 WHERE id=$1",[challenge.challenge_id]);
      await c.query("COMMIT"); return res.status(400).json({error:"The code is invalid or expired."});
    }
    const passwordHash=await security.hashPassword(b.newPassword);
    await c.query("UPDATE users SET password_hash=$2,updated_at=NOW() WHERE id=$1",[challenge.id,passwordHash]);
    await c.query("UPDATE auth_challenges SET consumed_at=NOW() WHERE id=$1",[challenge.challenge_id]);
    await c.query("UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL",[challenge.id]);
    await c.query("COMMIT");
    return res.json({ok:true,message:"Password updated. Please sign in again."});
  } catch {
    await c.query("ROLLBACK").catch(()=>{});
    return res.status(503).json({error:"Password reset is temporarily unavailable."});
  } finally { c.release(); }
});



/* GitHub OAuth is restricted to the verified ETHIO ONE Super Admin email. */
const GITHUB_STATE_COOKIE = "__Host-ethio_github_state";
function githubOAuthSettings(env) {
  const frontend = String(env.STUDIO_FRONTEND_ORIGIN || "https://ethio-one.onrender.com").replace(/\/$/, "");
  const redirectUri = String(env.GITHUB_OAUTH_REDIRECT_URI || "https://ethio-one-api.onrender.com/api/v1/auth/github/callback");
  return { frontend, redirectUri, clientId: String(env.GITHUB_OAUTH_CLIENT_ID || "").trim(),
    clientSecret: String(env.GITHUB_OAUTH_CLIENT_SECRET || "").trim() };
}
function clearGithubState(res) {
  res.append("Set-Cookie", GITHUB_STATE_COOKIE + "=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0");
}
router.get("/github/start", (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const config = githubOAuthSettings(env);
  if (!config.clientId || !config.clientSecret) return res.redirect(config.frontend + "/studio.html?studio_auth_error=github_not_configured");
  if (env.STUDIO_COOKIE_MODE !== "true") return res.redirect(config.frontend + "/studio.html?studio_auth_error=cookie_mode_required");
  const state = crypto.randomBytes(32).toString("hex");
  res.append("Set-Cookie", GITHUB_STATE_COOKIE + "=" + state + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", "read:user user:email");
  url.searchParams.set("state", state);
  return res.redirect(url.toString());
});
router.get("/github/callback", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const config = githubOAuthSettings(env);
  const frontendUrl = config.frontend + "/studio.html";
  const cookies = parseCookies(req.get("cookie"));
  const savedState = cookies[GITHUB_STATE_COOKIE] || "";
  const suppliedState = typeof req.query.state === "string" ? req.query.state : "";
  clearGithubState(res);
  if (!config.clientId || !config.clientSecret || env.STUDIO_COOKIE_MODE !== "true") return res.redirect(frontendUrl + "?studio_auth_error=cookie_mode_required");
  const saved = Buffer.from(savedState), supplied = Buffer.from(suppliedState);
  if (!req.query.code || !saved.length || saved.length !== supplied.length || !crypto.timingSafeEqual(saved, supplied)) {
    return res.redirect(frontendUrl + "?studio_auth_error=github_failed");
  }
  try {
    const tokenResponse = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code: String(req.query.code), redirect_uri: config.redirectUri }),
      signal: AbortSignal.timeout(15000)
    });
    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenData.access_token) throw new Error("oauth_token_exchange_failed");
    const headers = { Authorization: "Bearer " + tokenData.access_token, Accept: "application/vnd.github+json", "User-Agent": "ETHIO-ONE-Studio" };
    const [profileResponse, emailsResponse] = await Promise.all([
      fetch("https://api.github.com/user", { headers, signal: AbortSignal.timeout(15000) }),
      fetch("https://api.github.com/user/emails", { headers, signal: AbortSignal.timeout(15000) })
    ]);
    if (!profileResponse.ok || !emailsResponse.ok) throw new Error("oauth_profile_failed");
    const githubProfile = await profileResponse.json();
    const emails = await emailsResponse.json();
    const primary = Array.isArray(emails) ? emails.find(item => item.primary === true && item.verified === true) : null;
    const adminEmail = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
    if (!primary?.email || !adminEmail || String(primary.email).toLowerCase() !== adminEmail) return res.redirect(frontendUrl + "?studio_auth_error=github_not_allowed");
    const found = await req.app.locals.db.query(
      "SELECT u.id,u.username,u.email FROM users u JOIN user_roles r ON r.user_id=u.id " +
      "WHERE lower(u.email)=lower($1) AND lower(u.email)=lower($2) AND u.email_verified_at IS NOT NULL " +
      "AND u.status='active' AND r.role_key='super_admin' LIMIT 1",
      [primary.email, adminEmail]
    );
    const user = found.rows[0];
    if (!user) return res.redirect(frontendUrl + "?studio_auth_error=github_not_allowed");
    // The one-time OAuth state is validated; issue the existing HttpOnly API session for the trusted frontend.
    req.headers.origin = config.frontend;
    req.headers["x-studio-auth"] = "true";
    const session = await newSession(req.app.locals.db, user, env, req);
    issueBrowserSession(req, res, session);
    await recordSecurityEvent(req, { type: "studio_github_oauth_login", severity: "info", userId: user.id,
      metadata: { provider: "github", github_user_id: String(githubProfile.id || "") } });
    return res.redirect(frontendUrl + "?github_login=success");
  } catch (error) {
    console.error("Studio GitHub OAuth callback failed:", error?.name || "Error");
    return res.redirect(frontendUrl + "?studio_auth_error=github_failed");
  }
});

module.exports=router;
