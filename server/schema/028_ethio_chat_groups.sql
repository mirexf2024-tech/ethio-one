-- Separate Ethio Chat group data from Social communities; preserve all existing Social records.
CREATE TABLE IF NOT EXISTS chat_groups (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 name VARCHAR(80) NOT NULL CHECK(char_length(name) BETWEEN 2 AND 80),
 description VARCHAR(300) NOT NULL DEFAULT '',
 created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS chat_group_members (
 group_id UUID NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(16) NOT NULL DEFAULT 'member' CHECK(role IN('admin','moderator','member')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(group_id,user_id)
);
CREATE INDEX IF NOT EXISTS chat_group_members_user_idx ON chat_group_members(user_id,joined_at DESC);
CREATE TABLE IF NOT EXISTS chat_group_messages (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 group_id UUID NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
 sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(2000) NOT NULL DEFAULT '',
 media JSONB NOT NULL DEFAULT '[]'::jsonb,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK((char_length(body) BETWEEN 1 AND 2000) OR (char_length(body)=0 AND jsonb_array_length(media)>0))
);
CREATE INDEX IF NOT EXISTS chat_group_messages_recent_idx ON chat_group_messages(group_id,created_at DESC);
INSERT INTO schema_migrations(version) VALUES('028_ethio_chat_groups') ON CONFLICT(version) DO NOTHING;
