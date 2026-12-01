-- Creator verification applications based on public portfolio and account authenticity.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS creator_verified BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS social_creator_verification_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 creator_type VARCHAR(24) NOT NULL CHECK(creator_type IN('artist','musician','educator','journalist','organization','community_leader','other')),
 reason VARCHAR(1000) NOT NULL CHECK(char_length(reason) BETWEEN 50 AND 1000),
 portfolio_url VARCHAR(255),
 social_links JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(social_links)='array' AND jsonb_array_length(social_links)<=3),
 status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK(status IN('pending','approved','rejected','withdrawn')),
 reviewer_notes VARCHAR(500) NOT NULL DEFAULT '',
 reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS social_creator_verification_pending_idx ON social_creator_verification_requests(user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS social_creator_verification_queue_idx ON social_creator_verification_requests(status,created_at ASC);
INSERT INTO schema_migrations(version) VALUES('037_ethio_social_creator_verification') ON CONFLICT(version) DO NOTHING;
