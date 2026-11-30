-- ETHIO SOCIAL Story Highlights: persistent collections of a member's own stories.
CREATE TABLE IF NOT EXISTS social_story_highlights (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(40) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(char_length(trim(title)) BETWEEN 1 AND 40)
);
CREATE INDEX IF NOT EXISTS social_story_highlights_user_idx ON social_story_highlights(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS social_story_highlight_items (
 highlight_id UUID NOT NULL REFERENCES social_story_highlights(id) ON DELETE CASCADE,
 story_id UUID NOT NULL REFERENCES social_stories(id) ON DELETE CASCADE,
 position SMALLINT NOT NULL DEFAULT 0,
 added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(highlight_id,story_id)
);
CREATE INDEX IF NOT EXISTS social_story_highlight_items_story_idx ON social_story_highlight_items(story_id);
INSERT INTO schema_migrations(version) VALUES('013_ethio_social_story_highlights') ON CONFLICT(version) DO NOTHING;