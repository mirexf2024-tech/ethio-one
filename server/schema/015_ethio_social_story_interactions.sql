-- ETHIO SOCIAL story reactions and replies.
CREATE TABLE IF NOT EXISTS social_story_reactions (
 story_id UUID NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reaction VARCHAR(16) NOT NULL CHECK(reaction IN ('like','love','care','haha','wow')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(story_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_story_reactions_user_idx ON social_story_reactions(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS social_story_replies (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 story_id UUID NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body VARCHAR(500) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(char_length(trim(body)) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS social_story_replies_story_idx ON social_story_replies(story_id,created_at ASC);
INSERT INTO schema_migrations(version) VALUES('015_ethio_social_story_interactions') ON CONFLICT(version) DO NOTHING;