-- Scheduled Social posts. Publishing is performed by the API worker.
CREATE TABLE IF NOT EXISTS social_scheduled_posts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '',
 media JSONB NOT NULL DEFAULT '[]'::jsonb,
 visibility VARCHAR(16) NOT NULL DEFAULT 'public' CHECK(visibility IN('public','followers')),
 scheduled_for TIMESTAMPTZ NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'scheduled' CHECK(status IN('scheduled','published','cancelled')),
 post_id UUID REFERENCES social_posts(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 published_at TIMESTAMPTZ,
 CHECK(char_length(body)<=2000),
 CHECK(jsonb_typeof(media)='array' AND jsonb_array_length(media)<=4),
 CHECK(char_length(body)>0 OR jsonb_array_length(media)>0)
);
CREATE INDEX IF NOT EXISTS social_scheduled_posts_due_idx ON social_scheduled_posts(scheduled_for,id) WHERE status='scheduled';
CREATE INDEX IF NOT EXISTS social_scheduled_posts_user_idx ON social_scheduled_posts(user_id,scheduled_for DESC);
INSERT INTO schema_migrations(version) VALUES('035_ethio_social_scheduled_posts') ON CONFLICT(version) DO NOTHING;
