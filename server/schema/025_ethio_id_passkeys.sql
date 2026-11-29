-- ETHIO ID WebAuthn passkeys. Public keys only; biometric material remains on-device.
CREATE TABLE IF NOT EXISTS user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key BYTEA NOT NULL,
  sign_count BIGINT NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
  transports JSONB NOT NULL DEFAULT '[]'::jsonb,
  device_type VARCHAR(24) NOT NULL DEFAULT 'unknown',
  backed_up BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS user_passkeys_user_idx
  ON user_passkeys (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS passkey_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('registration', 'authentication')),
  challenge TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS passkey_challenges_lookup_idx
  ON passkey_challenges (user_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS passkey_challenges_expiry_idx
  ON passkey_challenges (expires_at)
  WHERE consumed_at IS NULL;

INSERT INTO schema_migrations (version)
VALUES ('025_ethio_id_passkeys')
ON CONFLICT (version) DO NOTHING;
