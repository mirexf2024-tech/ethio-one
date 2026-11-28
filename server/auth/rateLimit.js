"use strict";

const crypto = require("node:crypto");

/**
 * Persist a bounded attempt counter for an action + (client IP, identifier).
 * Only an HMAC digest is stored; raw contact details and IP addresses never
 * enter the database. Pairing the identifier with the IP avoids account-wide
 * lockouts that could let an attacker deny service to a victim.
 */
async function consumeAuthAttempt(db, env, { action, identity, ip, limit, windowSeconds }) {
  if (!db || !env?.AUTH_CHALLENGE_PEPPER || String(env.AUTH_CHALLENGE_PEPPER).length < 32) {
    throw new Error("Authentication rate limiting is not configured.");
  }
  if (!/^[a-z_]{2,40}$/.test(String(action || "")) ||
      typeof identity !== "string" || !identity.trim() ||
      !Number.isInteger(limit) || limit < 1 ||
      !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new TypeError("Invalid authentication rate-limit request.");
  }

  const scope = String(ip || "unknown") + ":" + identity.trim().toLowerCase();
  const scopeDigest = crypto.createHmac("sha256", env.AUTH_CHALLENGE_PEPPER)
    .update(scope)
    .digest("hex");

  const result = await db.query(
    `INSERT INTO auth_rate_limits (action, scope_digest, window_started_at, attempt_count)
     VALUES ($1, $2, NOW(), 1)
     ON CONFLICT (action, scope_digest) DO UPDATE SET
       attempt_count = CASE
         WHEN auth_rate_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN 1
         ELSE auth_rate_limits.attempt_count + 1
       END,
       window_started_at = CASE
         WHEN auth_rate_limits.window_started_at <= NOW() - ($3 * INTERVAL '1 second') THEN NOW()
         ELSE auth_rate_limits.window_started_at
       END,
       updated_at = NOW()
     RETURNING attempt_count, window_started_at`,
    [action, scopeDigest, windowSeconds]
  );

  const row = result.rows[0];
  const allowed = Number(row.attempt_count) <= limit;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((new Date(row.window_started_at).getTime() + windowSeconds * 1000 - Date.now()) / 1000)
  );
  return { allowed, retryAfterSeconds };
}

module.exports = { consumeAuthAttempt };
