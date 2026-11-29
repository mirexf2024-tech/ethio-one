-- Ethio Tube channels, public videos and safe engagement records.
CREATE TABLE IF NOT EXISTS tube_channels (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 handle VARCHAR(30) NOT NULL UNIQUE CHECK(handle ~ '^[a-zA-Z0-9_]{3,30}$'),
 display_name VARCHAR(80) NOT NULL CHECK(char_length(display_name) BETWEEN 2 AND 80),
 description VARCHAR(500) NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tube_videos (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 channel_id UUID NOT NULL REFERENCES tube_channels(id) ON DELETE CASCADE,
 media_asset_id UUID NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
 thumbnail_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
 title VARCHAR(120) NOT NULL CHECK(char_length(title) BETWEEN 3 AND 120),
 description VARCHAR(3000) NOT NULL DEFAULT '',
 visibility VARCHAR(12) NOT NULL DEFAULT 'public' CHECK(visibility IN('public','unlisted','private')),
 status VARCHAR(12) NOT NULL DEFAULT 'published' CHECK(status IN('published','removed')),
 view_count BIGINT NOT NULL DEFAULT 0 CHECK(view_count>=0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tube_videos_feed_idx ON tube_videos(created_at DESC) WHERE status='published' AND visibility='public';
CREATE INDEX IF NOT EXISTS tube_videos_channel_idx ON tube_videos(channel_id,created_at DESC);
CREATE TABLE IF NOT EXISTS tube_video_likes (
 video_id UUID NOT NULL REFERENCES tube_videos(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(video_id,user_id)
);
CREATE TABLE IF NOT EXISTS tube_video_views (
 video_id UUID NOT NULL REFERENCES tube_videos(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(video_id,user_id)
);
CREATE TABLE IF NOT EXISTS tube_video_comments (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 video_id UUID NOT NULL REFERENCES tube_videos(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(1000) NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1000),
 status VARCHAR(12) NOT NULL DEFAULT 'published' CHECK(status IN('published','removed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tube_video_comments_idx ON tube_video_comments(video_id,created_at ASC) WHERE status='published';
CREATE TABLE IF NOT EXISTS tube_subscriptions (
 channel_id UUID NOT NULL REFERENCES tube_channels(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(channel_id,user_id)
);
CREATE INDEX IF NOT EXISTS tube_subscriptions_user_idx ON tube_subscriptions(user_id,created_at DESC);
INSERT INTO schema_migrations(version) VALUES('029_ethio_tube_foundation') ON CONFLICT(version) DO NOTHING;
