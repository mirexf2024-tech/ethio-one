-- Additive audience interaction tables for Ethio Live.
CREATE TABLE IF NOT EXISTS live_room_messages (
 id BIGSERIAL PRIMARY KEY,
 room_id UUID NOT NULL REFERENCES live_rooms(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(500) NOT NULL CHECK(char_length(body) BETWEEN 1 AND 500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ,
 deleted_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS live_room_messages_cursor_idx ON live_room_messages(room_id,id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS live_room_reactions (
 id BIGSERIAL PRIMARY KEY,
 room_id UUID NOT NULL REFERENCES live_rooms(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction VARCHAR(12) NOT NULL CHECK(reaction IN('heart','fire','clap','wow')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS live_room_reactions_recent_idx ON live_room_reactions(room_id,created_at DESC);

CREATE TABLE IF NOT EXISTS live_room_guest_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 room_id UUID NOT NULL REFERENCES live_rooms(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','rejected','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 decided_at TIMESTAMPTZ,
 decided_by UUID REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS live_room_guest_requests_pending_unique ON live_room_guest_requests(room_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS live_room_guest_requests_host_idx ON live_room_guest_requests(room_id,status,created_at);
INSERT INTO schema_migrations(version) VALUES('039_ethio_live_interactions') ON CONFLICT(version) DO NOTHING;
