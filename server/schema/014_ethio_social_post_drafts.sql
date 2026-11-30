-- ETHIO SOCIAL post drafts: private, unpublished compositions.
CREATE TABLE IF NOT EXISTS social_post_drafts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '',
 media JSONB NOT NULL DEFAULT '[]'::jsonb,
 visibility VARCHAR(16) NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','followers')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(char_length(body)<=2000),
 CHECK(jsonb_typeof(media)='array' AND jsonb_array_length(media)<=4)
);
CREATE INDEX IF NOT EXISTS social_post_drafts_user_idx ON social_post_drafts(user_id,updated_at DESC);
INSERT INTO schema_migrations(version) VALUES('014_ethio_social_post_drafts') ON CONFLICT(version) DO NOTHING;