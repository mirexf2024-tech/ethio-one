-- ETHIO ID one-time recovery codes. Only HMAC digests are stored.
CREATE TABLE IF NOT EXISTS user_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_digest CHAR(64) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS user_recovery_codes_user_idx
  ON user_recovery_codes (user_id, created_at DESC);
INSERT INTO schema_migrations (version)
VALUES ('026_ethio_id_recovery_codes')
ON CONFLICT (version) DO NOTHING;
