ALTER TABLE social_groups
  ADD COLUMN visibility text NOT NULL DEFAULT 'public',
  ADD COLUMN invite_code_hash text,
  ADD COLUMN invite_code_updated_at timestamptz;

ALTER TABLE social_groups
  ADD CONSTRAINT social_groups_visibility_check
  CHECK (visibility IN ('public','private'));

CREATE INDEX social_groups_visibility_created_idx
  ON social_groups(visibility, created_at DESC);

INSERT INTO schema_migrations(version) VALUES('030_ethio_social_private_communities') ON CONFLICT(version) DO NOTHING;
