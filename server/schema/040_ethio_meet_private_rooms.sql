-- ETHIO MEET private meeting rooms. Separate namespace and ACL from public ETHIO LIVE.
CREATE TABLE IF NOT EXISTS meet_rooms (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 room_name VARCHAR(48) NOT NULL UNIQUE,
 title VARCHAR(90) NOT NULL CHECK(char_length(title) BETWEEN 3 AND 90),
 host_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 invite_code_hash CHAR(64) NOT NULL,
 status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK(status IN('active','ended')),
 max_participants SMALLINT NOT NULL DEFAULT 50 CHECK(max_participants BETWEEN 2 AND 50),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW()+INTERVAL '8 hours'),
 ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS meet_rooms_host_active_idx ON meet_rooms(host_user_id,created_at DESC) WHERE status='active';
CREATE TABLE IF NOT EXISTS meet_room_members (
 room_id UUID NOT NULL REFERENCES meet_rooms(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(10) NOT NULL DEFAULT 'participant' CHECK(role IN('host','participant')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 left_at TIMESTAMPTZ,
 PRIMARY KEY(room_id,user_id)
);
CREATE INDEX IF NOT EXISTS meet_room_members_active_idx ON meet_room_members(room_id) WHERE left_at IS NULL;
INSERT INTO schema_migrations(version) VALUES('040_ethio_meet_private_rooms') ON CONFLICT(version) DO NOTHING;
