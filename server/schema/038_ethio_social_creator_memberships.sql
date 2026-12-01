-- Free creator memberships. Paid collection and creator payout are intentionally disabled until provider settlement is approved.
CREATE TABLE IF NOT EXISTS social_creator_tiers (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(60) NOT NULL CHECK(char_length(title) BETWEEN 3 AND 60),
 description VARCHAR(300) NOT NULL DEFAULT '',
 price_minor BIGINT NOT NULL DEFAULT 0 CHECK(price_minor>=0),
 currency CHAR(3) NOT NULL DEFAULT 'ETB' CHECK(currency='ETB'),
 billing_interval VARCHAR(12) NOT NULL DEFAULT 'none' CHECK(billing_interval IN('none','month','year')),
 status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK(status IN('active','draft','retired')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK((price_minor=0 AND billing_interval='none') OR (price_minor>0 AND billing_interval IN('month','year')))
);
CREATE UNIQUE INDEX IF NOT EXISTS social_creator_one_free_tier_idx ON social_creator_tiers(creator_id) WHERE status='active' AND price_minor=0;
CREATE TABLE IF NOT EXISTS social_creator_memberships (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 tier_id UUID NOT NULL REFERENCES social_creator_tiers(id) ON DELETE CASCADE,
 creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 member_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status VARCHAR(12) NOT NULL DEFAULT 'active' CHECK(status IN('active','cancelled')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 cancelled_at TIMESTAMPTZ,
 UNIQUE(tier_id,member_id),
 CHECK(creator_id<>member_id)
);
CREATE INDEX IF NOT EXISTS social_creator_memberships_member_idx ON social_creator_memberships(member_id,joined_at DESC) WHERE status='active';
CREATE INDEX IF NOT EXISTS social_creator_memberships_creator_idx ON social_creator_memberships(creator_id,joined_at DESC) WHERE status='active';
CREATE TABLE IF NOT EXISTS social_creator_member_posts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(2000) NOT NULL CHECK(char_length(body) BETWEEN 1 AND 2000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS social_creator_member_posts_feed_idx ON social_creator_member_posts(creator_id,created_at DESC) WHERE deleted_at IS NULL;
INSERT INTO schema_migrations(version) VALUES('038_ethio_social_creator_memberships') ON CONFLICT(version) DO NOTHING;
