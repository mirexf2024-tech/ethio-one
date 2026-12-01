-- Ethio Social broadcast channels: public, one-to-many publishing.
CREATE TABLE IF NOT EXISTS social_broadcast_channels (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name VARCHAR(80) NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
 handle VARCHAR(32) NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,32}$'),
 description VARCHAR(300) NOT NULL DEFAULT '',
 visibility VARCHAR(16) NOT NULL DEFAULT 'public' CHECK (visibility='public'),
 status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_broadcast_channels_owner_idx ON social_broadcast_channels(owner_id,created_at DESC);
CREATE INDEX IF NOT EXISTS social_broadcast_channels_discover_idx ON social_broadcast_channels(created_at DESC) WHERE status='active' AND visibility='public';

CREATE TABLE IF NOT EXISTS social_broadcast_channel_members (
 channel_id UUID NOT NULL REFERENCES social_broadcast_channels(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(16) NOT NULL DEFAULT 'subscriber' CHECK (role IN ('owner','admin','subscriber')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(channel_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_broadcast_channel_members_user_idx ON social_broadcast_channel_members(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS social_broadcast_channel_posts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 channel_id UUID NOT NULL REFERENCES social_broadcast_channels(id) ON DELETE CASCADE,
 author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL DEFAULT '',
 media JSONB NOT NULL DEFAULT '[]'::jsonb,
 status VARCHAR(16) NOT NULL DEFAULT 'published' CHECK (status IN ('published','removed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK (char_length(body)<=3000),
 CHECK (jsonb_typeof(media)='array' AND jsonb_array_length(media)<=4),
 CHECK (char_length(body)>0 OR jsonb_array_length(media)>0)
);
CREATE INDEX IF NOT EXISTS social_broadcast_channel_posts_feed_idx ON social_broadcast_channel_posts(channel_id,created_at DESC) WHERE status='published';

INSERT INTO schema_migrations(version) VALUES('031_ethio_social_broadcast_channels') ON CONFLICT(version) DO NOTHING;
