-- Ethio Live rooms are owned by Ethio Live, not Ethio Social.
CREATE TABLE IF NOT EXISTS live_rooms (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 room_name VARCHAR(48) NOT NULL UNIQUE,
 title VARCHAR(90) NOT NULL CHECK(char_length(title) BETWEEN 3 AND 90),
 description VARCHAR(500) NOT NULL DEFAULT '',
 host_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status VARCHAR(10) NOT NULL DEFAULT 'live' CHECK(status IN('live','ended')),
 visibility VARCHAR(10) NOT NULL DEFAULT 'public' CHECK(visibility IN('public')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW()+INTERVAL '3 hours'),
 ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS live_rooms_discovery_idx ON live_rooms(created_at DESC) WHERE status='live' AND visibility='public';
CREATE TABLE IF NOT EXISTS live_room_members (
 room_id UUID NOT NULL REFERENCES live_rooms(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(10) NOT NULL DEFAULT 'listener' CHECK(role IN('host','speaker','listener')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 left_at TIMESTAMPTZ,
 PRIMARY KEY(room_id,user_id)
);
CREATE INDEX IF NOT EXISTS live_room_members_active_idx ON live_room_members(room_id,role) WHERE left_at IS NULL;
INSERT INTO schema_migrations(version) VALUES('031_ethio_live_rooms') ON CONFLICT(version) DO NOTHING;
