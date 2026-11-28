-- ETHIO ID per-identifier attempt throttling.
-- Stores HMAC digests only; never store raw phone numbers, emails, usernames, or IPs.

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  action VARCHAR(40) NOT NULL,
  scope_digest CHAR(64) NOT NULL,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (action, scope_digest)
);

CREATE INDEX IF NOT EXISTS auth_rate_limits_updated_idx
  ON auth_rate_limits (updated_at);

INSERT INTO schema_migrations (version)
VALUES ('024_auth_rate_limits')
ON CONFLICT (version) DO NOTHING;
