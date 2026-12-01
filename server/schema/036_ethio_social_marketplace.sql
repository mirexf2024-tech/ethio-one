-- Local community listings. Payments and escrow are deliberately handled outside Social.
CREATE TABLE IF NOT EXISTS social_marketplace_listings (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(100) NOT NULL CHECK(char_length(title) BETWEEN 5 AND 100),
 description VARCHAR(2000) NOT NULL CHECK(char_length(description) BETWEEN 10 AND 2000),
 category VARCHAR(20) NOT NULL CHECK(category IN('electronics','fashion','home','vehicles','property','agriculture','services','education','other')),
 condition VARCHAR(10) NOT NULL DEFAULT 'used' CHECK(condition IN('new','used','service')),
 price_etb NUMERIC(12,2) NOT NULL CHECK(price_etb>=0),
 city VARCHAR(80) NOT NULL CHECK(char_length(city) BETWEEN 2 AND 80),
 region VARCHAR(80) NOT NULL DEFAULT '',
 media JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(media)='array' AND jsonb_array_length(media)<=4),
 status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK(status IN('active','sold','removed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS social_marketplace_active_idx ON social_marketplace_listings(created_at DESC) WHERE status='active';
CREATE INDEX IF NOT EXISTS social_marketplace_category_idx ON social_marketplace_listings(category,created_at DESC) WHERE status='active';
CREATE INDEX IF NOT EXISTS social_marketplace_seller_idx ON social_marketplace_listings(seller_id,created_at DESC);
CREATE TABLE IF NOT EXISTS social_marketplace_reports (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id UUID NOT NULL REFERENCES social_marketplace_listings(id) ON DELETE CASCADE,
 reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reason VARCHAR(20) NOT NULL CHECK(reason IN('spam','counterfeit','misleading','unsafe','prohibited','harassment','other')),
 details VARCHAR(500) NOT NULL DEFAULT '',
 status VARCHAR(16) NOT NULL DEFAULT 'open' CHECK(status IN('open','reviewing','actioned','dismissed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewed_at TIMESTAMPTZ,
 reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
 UNIQUE(listing_id,reporter_id)
);
CREATE INDEX IF NOT EXISTS social_marketplace_reports_queue_idx ON social_marketplace_reports(status,created_at ASC);
INSERT INTO schema_migrations(version) VALUES('036_ethio_social_marketplace') ON CONFLICT(version) DO NOTHING;
