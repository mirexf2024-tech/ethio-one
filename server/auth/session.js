"use strict";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Check the backing database session on every protected API request.
 * Access-token claims alone are not sufficient after logout, password reset,
 * refresh-token reuse, or account suspension.
 */
async function hasActiveSession(db, payload) {
  if (!db || !payload || !UUID.test(String(payload.sub || "")) ||
      !UUID.test(String(payload.sid || ""))) return false;
  const result = await db.query(
    "SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id " +
    "WHERE s.id=$1 AND s.user_id=$2 AND s.revoked_at IS NULL " +
    "AND s.expires_at>NOW() AND u.status='active' LIMIT 1",
    [payload.sid, payload.sub]
  );
  return result.rows.length > 0;
}

module.exports = { hasActiveSession };
