"use strict";

const express = require("express");
const crypto = require("node:crypto");
const { accessTokenFromRequest, csrfValid, issueBrowserSession } = require("./session");

const router = express.Router();

function readPayload(token, secret) {
  if (typeof token !== "string" || token.length > 2048 || !secret || String(secret).length < 32) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const expected = crypto.createHmac("sha256", secret).update(parts[0] + "." + parts[1]).digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (!/^[0-9a-f-]{36}$/i.test(String(payload.sub || "")) ||
        !/^[0-9a-f-]{36}$/i.test(String(payload.sid || "")) ||
        !Number.isInteger(payload.exp) || payload.exp <= now) return null;
    return payload;
  } catch { return null; }
}

async function requireActiveSession(req, res, next) {
  const env = req.app.locals.authEnv || process.env;
  const db = req.app.locals.db;
  const payload = readPayload(accessTokenFromRequest(req), env.ACCESS_TOKEN_SECRET);
  if (!payload || !db || !csrfValid(req)) return res.status(401).json({ error: "Please sign in again." });
  try {
    const result = await db.query(
      "SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id " +
      "WHERE s.id=$1 AND s.user_id=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW() AND u.status='active' LIMIT 1",
      [payload.sid, payload.sub]
    );
    if (!result.rowCount) return res.status(401).json({ error: "Please sign in again." });
    req.authUserId = payload.sub;
    next();
  } catch {
    return res.status(503).json({ error: "Passkey service is temporarily unavailable." });
  }
}

function requestOrigin(req, env) {
  const origin = req.get("origin");
  const allowed = String(env.CORS_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") return null;
    const rpID = env.WEBAUTHN_RP_ID || parsed.hostname;
    if (parsed.hostname !== rpID && !parsed.hostname.endsWith("." + rpID)) return null;
    return { origin, rpID };
  } catch { return null; }
}


function createAccessToken(user, env, sessionId) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, sid: sessionId, username: user.username,
    iat: now, exp: now + 900
  })).toString("base64url");
  const input = header + "." + payload;
  return input + "." + crypto.createHmac("sha256", env.ACCESS_TOKEN_SECRET).update(input).digest("base64url");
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
  if (device === "Unknown device" && android?.[1]) {
    const model = android[1].trim().replace(/\s+/g, " ").slice(0, 80);
    device = /^(SM-|Samsung)/i.test(model) ? "Samsung " + model.replace(/^Samsung\s*/i, "") : model;
  } else if (device === "Unknown device" && /iPhone/i.test(ua)) device = "Apple iPhone";
  else if (/iPad/i.test(ua)) device = "Apple iPad";
  else if (/Windows NT/i.test(ua)) device = "Windows PC";
  else if (/Macintosh|Mac OS X/i.test(ua)) device = "Mac";
  else if (/Linux/i.test(ua)) device = "Linux device";
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/OPR\//i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/CriOS\//i.test(ua)) browser = "Chrome (iOS)";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  return { device, browser };
}
async function createSession(db, user, env, req) {
  const refreshToken = crypto.randomBytes(48).toString("base64url");
  const digest = crypto.createHash("sha256").update(refreshToken).digest("hex");
  const created = await db.query(
    "INSERT INTO auth_sessions (user_id,family_id,refresh_token_digest,expires_at,device_label,browser_label) VALUES ($1,gen_random_uuid(),$2,NOW()+INTERVAL '30 days',$3,$4) RETURNING id",
    [user.id, digest, sessionDevice(req).device, sessionDevice(req).browser]
  );
  return {
    accessToken: createAccessToken(user, env, created.rows[0].id),
    refreshToken, tokenType: "Bearer", expiresIn: 900
  };
}

// Passwordless sign-in requires the account's ETHIO ID or username first.
// This prevents account enumeration: unknown accounts receive the same generic response.
router.post("/authentication/options", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const relyingParty = requestOrigin(req, env);
  const identity = typeof req.body?.identity === "string" ? req.body.identity.trim() : "";
  if (!relyingParty || !identity || identity.length > 120) {
    return res.status(400).json({ error: "Enter your ETHIO ID or username." });
  }
  try {
    const db = req.app.locals.db;
    const found = await db.query(
      "SELECT id,ethio_id,full_name,username,email,phone,account_type,status,email_verified_at,phone_verified_at,identity_verification_status,identity_verification_updated_at,created_at FROM users WHERE status='active' AND (lower(ethio_id)=lower($1) OR lower(username)=lower($1)) LIMIT 1",
      [identity]
    );
    const user = found.rows[0];
    if (!user) return res.status(401).json({ error: "Passkey sign-in is unavailable for this account." });
    const credentials = await db.query(
      "SELECT credential_id,transports FROM user_passkeys WHERE user_id=$1 ORDER BY created_at DESC",
      [user.id]
    );
    if (!credentials.rowCount) return res.status(401).json({ error: "Passkey sign-in is unavailable for this account." });
    const { generateAuthenticationOptions } = await import("@simplewebauthn/server");
    const options = await generateAuthenticationOptions({
      rpID: relyingParty.rpID,
      timeout: 60000,
      userVerification: "required",
      allowCredentials: credentials.rows.map((row) => ({
        id: row.credential_id, transports: row.transports || []
      }))
    });
    await db.query("DELETE FROM passkey_challenges WHERE user_id=$1 AND purpose='authentication'", [user.id]);
    await db.query(
      "INSERT INTO passkey_challenges (user_id,purpose,challenge,expires_at) VALUES ($1,'authentication',$2,NOW()+INTERVAL '5 minutes')",
      [user.id, options.challenge]
    );
    return res.json(options);
  } catch (error) {
    console.error("Passkey authentication options failed:", { name: error?.name || "Error" });
    return res.status(503).json({ error: "Passkey sign-in is temporarily unavailable." });
  }
});

router.post("/authentication/verify", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const relyingParty = requestOrigin(req, env);
  const response = req.body;
  if (!relyingParty || !response || response.type !== "public-key" || typeof response.id !== "string") {
    return res.status(400).json({ error: "Invalid passkey response." });
  }
  const db = req.app.locals.db;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const credentialResult = await client.query(
      "SELECT p.user_id,p.credential_id,p.public_key,p.sign_count,p.transports,p.device_type,p.backed_up,u.id,u.ethio_id,u.full_name,u.username,u.email,u.phone,u.account_type,u.status,u.email_verified_at,u.phone_verified_at,u.identity_verification_status,u.identity_verification_updated_at,u.created_at " +
      "FROM user_passkeys p JOIN users u ON u.id=p.user_id WHERE p.credential_id=$1 AND u.status='active' FOR UPDATE OF p",
      [response.id]
    );
    const credential = credentialResult.rows[0];
    if (!credential) {
      await client.query("ROLLBACK");
      return res.status(401).json({ error: "Passkey sign-in failed. Check your ETHIO ID and try again." });
    }
    const pending = await client.query(
      "SELECT id,challenge FROM passkey_challenges WHERE user_id=$1 AND purpose='authentication' AND consumed_at IS NULL AND expires_at>NOW() ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [credential.user_id]
    );
    if (!pending.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Passkey sign-in expired. Start again." });
    }
    const { verifyAuthenticationResponse } = await import("@simplewebauthn/server");
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: pending.rows[0].challenge,
      expectedOrigin: relyingParty.origin,
      expectedRPID: relyingParty.rpID,
      credential: {
        id: credential.credential_id,
        publicKey: new Uint8Array(credential.public_key),
        counter: Number(credential.sign_count),
        transports: credential.transports || []
      },
      requireUserVerification: true
    });
    if (!verification.verified) {
      await client.query("ROLLBACK");
      return res.status(401).json({ error: "Passkey sign-in failed. Try again." });
    }
    await client.query(
      "UPDATE user_passkeys SET sign_count=$1,last_used_at=NOW() WHERE credential_id=$2",
      [verification.authenticationInfo.newCounter, credential.credential_id]
    );
    await client.query("UPDATE passkey_challenges SET consumed_at=NOW() WHERE id=$1", [pending.rows[0].id]);
    const session = await createSession(client, { id: credential.user_id, username: credential.username }, env, req);
    await client.query("COMMIT");
    return res.json({ ok: true, user: { id: credential.user_id, ethioId: credential.ethio_id, fullName: credential.full_name, username: credential.username, email: credential.email, phone: credential.phone, accountType: credential.account_type, status: credential.status, emailVerified: !!credential.email_verified_at, phoneVerified: !!credential.phone_verified_at, identityVerificationStatus: credential.identity_verification_status || "unverified", identityVerificationUpdatedAt: credential.identity_verification_updated_at || null, createdAt: credential.created_at }, ...issueBrowserSession(req, res, session) });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Passkey authentication verification failed:", { name: error?.name || "Error" });
    return res.status(401).json({ error: "Passkey sign-in could not be verified." });
  } finally {
    client.release();
  }
});

router.use(requireActiveSession);

router.get("/", async (req, res) => {
  try {
    const result = await req.app.locals.db.query(
      "SELECT credential_id, device_type, backed_up, transports, created_at, last_used_at " +
      "FROM user_passkeys WHERE user_id=$1 ORDER BY created_at DESC",
      [req.authUserId]
    );
    return res.json({ passkeys: result.rows.map((row) => ({
      id: row.credential_id,
      deviceType: row.device_type,
      backedUp: row.backed_up,
      transports: row.transports || [],
      createdAt: row.created_at,
      lastUsedAt: row.last_used_at
    })) });
  } catch {
    return res.status(503).json({ error: "Passkey list is temporarily unavailable." });
  }
});

router.post("/registration/options", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const relyingParty = requestOrigin(req, env);
  if (!relyingParty) return res.status(403).json({ error: "This website is not allowed to register passkeys." });
  try {
    const db = req.app.locals.db;
    const found = await db.query("SELECT id,username,full_name FROM users WHERE id=$1 AND status='active'", [req.authUserId]);
    const user = found.rows[0];
    if (!user) return res.status(401).json({ error: "Please sign in again." });
    const { generateRegistrationOptions } = await import("@simplewebauthn/server");
    const existing = await db.query("SELECT credential_id,transports FROM user_passkeys WHERE user_id=$1", [user.id]);
    const options = await generateRegistrationOptions({
      rpName: "ETHIO ONE",
      rpID: relyingParty.rpID,
      userID: new Uint8Array(Buffer.from(user.id.replace(/-/g, ""), "hex")),
      userName: user.username,
      userDisplayName: user.full_name,
      attestationType: "none",
      timeout: 60000,
      excludeCredentials: existing.rows.map((item) => ({ id: item.credential_id, transports: item.transports || [] })),
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "required",
        userVerification: "required"
      }
    });
    await db.query("DELETE FROM passkey_challenges WHERE user_id=$1 AND purpose='registration'", [user.id]);
    await db.query(
      "INSERT INTO passkey_challenges (user_id,purpose,challenge,expires_at) VALUES ($1,'registration',$2,NOW()+INTERVAL '5 minutes')",
      [user.id, options.challenge]
    );
    return res.json(options);
  } catch (error) {
    console.error("Passkey registration options failed:", { name: error?.name || "Error" });
    return res.status(503).json({ error: "Could not prepare passkey registration. Please try again." });
  }
});

router.post("/registration/verify", async (req, res) => {
  const env = req.app.locals.authEnv || process.env;
  const relyingParty = requestOrigin(req, env);
  if (!relyingParty) return res.status(403).json({ error: "This website is not allowed to register passkeys." });
  const response = req.body;
  if (!response || response.type !== "public-key" || typeof response.id !== "string") {
    return res.status(400).json({ error: "Invalid passkey response." });
  }
  const db = req.app.locals.db;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const pending = await client.query(
      "SELECT id,challenge FROM passkey_challenges WHERE user_id=$1 AND purpose='registration' AND consumed_at IS NULL AND expires_at>NOW() ORDER BY created_at DESC LIMIT 1 FOR UPDATE",
      [req.authUserId]
    );
    if (!pending.rowCount) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Passkey registration expired. Start again." });
    }
    const { verifyRegistrationResponse } = await import("@simplewebauthn/server");
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: pending.rows[0].challenge,
      expectedOrigin: relyingParty.origin,
      expectedRPID: relyingParty.rpID,
      requireUserVerification: true
    });
    if (!verification.verified || !verification.registrationInfo) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Passkey verification failed." });
    }
    const credential = verification.registrationInfo.credential;
    const deviceType = verification.registrationInfo.credentialDeviceType || "unknown";
    const backedUp = !!verification.registrationInfo.credentialBackedUp;
    const transports = Array.isArray(response.response?.transports) ? response.response.transports : [];
    await client.query(
      "INSERT INTO user_passkeys (user_id,credential_id,public_key,sign_count,transports,device_type,backed_up) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [req.authUserId, credential.id, Buffer.from(credential.publicKey), credential.counter, JSON.stringify(transports), deviceType, backedUp]
    );
    await client.query("UPDATE passkey_challenges SET consumed_at=NOW() WHERE id=$1", [pending.rows[0].id]);
    await client.query("COMMIT");
    return res.json({ ok: true, passkey: { id: credential.id, deviceType, backedUp, transports } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error?.code === "23505") return res.status(409).json({ error: "This passkey is already registered." });
    console.error("Passkey registration verification failed:", { name: error?.name || "Error" });
    return res.status(400).json({ error: "Passkey could not be verified. Please try again." });
  } finally {
    client.release();
  }
});

router.delete("/:credentialId", async (req, res) => {
  const credentialId = req.params.credentialId;
  if (typeof credentialId !== "string" || credentialId.length < 8 || credentialId.length > 1024) {
    return res.status(400).json({ error: "Invalid passkey identifier." });
  }
  try {
    const result = await req.app.locals.db.query(
      "DELETE FROM user_passkeys WHERE user_id=$1 AND credential_id=$2 RETURNING credential_id",
      [req.authUserId, credentialId]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Passkey not found." });
    return res.json({ ok: true });
  } catch {
    return res.status(503).json({ error: "Passkey could not be removed." });
  }
});

module.exports = router;
