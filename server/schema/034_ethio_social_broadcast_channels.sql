-- One-way announcement channels for Ethio Social.
CREATE TABLE IF NOT EXISTS social_channels (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(80) NOT NULL CHECK(char_length(title) BETWEEN 3 AND 80),
 description VARCHAR(500) NOT NULL DEFAULT '',
 status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK(status IN('active','archived')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_channels_active_idx ON social_channels(created_at DESC) WHERE status='active';
CREATE INDEX IF NOT EXISTS social_channels_owner_idx ON social_channels(owner_id,created_at DESC);
CREATE TABLE IF NOT EXISTS social_channel_members (
 channel_id UUID NOT NULL REFERENCES social_channels(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(8) NOT NULL DEFAULT 'member' CHECK(role IN('owner','admin','member')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 left_at TIMESTAMPTZ,
 PRIMARY KEY(channel_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_channel_members_active_idx ON social_channel_members(channel_id,role) WHERE left_at IS NULL;
CREATE INDEX IF NOT EXISTS social_channel_members_user_idx ON social_channel_members(user_id,channel_id) WHERE left_at IS NULL;
CREATE TABLE IF NOT EXISTS social_channel_posts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 channel_id UUID NOT NULL REFERENCES social_channels(id) ON DELETE CASCADE,
 author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(4000) NOT NULL CHECK(char_length(body) BETWEEN 1 AND 4000),
 is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 edited_at TIMESTAMPTZ,
 deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS social_channel_posts_feed_idx ON social_channel_posts(channel_id,is_pinned DESC,created_at DESC) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS social_channel_post_reactions (
 post_id UUID NOT NULL REFERENCES social_channel_posts(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction VARCHAR(12) NOT NULL CHECK(reaction IN('like','love','support','insightful')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(post_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_channel_reactions_user_idx ON social_channel_post_reactions(user_id,post_id);
INSERT INTO schema_migrations(version) VALUES('034_ethio_social_broadcast_channels') ON CONFLICT(version) DO NOTHING;
