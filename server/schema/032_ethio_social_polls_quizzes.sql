-- Structured polls and quizzes for Ethio Social.
CREATE TABLE IF NOT EXISTS social_polls (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(140) NOT NULL CHECK(char_length(title) BETWEEN 5 AND 140),
 description VARCHAR(500) NOT NULL DEFAULT '',
 kind VARCHAR(8) NOT NULL DEFAULT 'poll' CHECK(kind IN('poll','quiz')),
 allow_multiple BOOLEAN NOT NULL DEFAULT FALSE,
 status VARCHAR(8) NOT NULL DEFAULT 'open' CHECK(status IN('open','closed')),
 ends_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 closed_at TIMESTAMPTZ,
 CHECK(kind<>'quiz' OR allow_multiple=FALSE)
);
CREATE INDEX IF NOT EXISTS social_polls_created_idx ON social_polls(created_at DESC);
CREATE INDEX IF NOT EXISTS social_polls_author_idx ON social_polls(author_id,created_at DESC);
CREATE TABLE IF NOT EXISTS social_poll_options (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 poll_id UUID NOT NULL REFERENCES social_polls(id) ON DELETE CASCADE,
 label VARCHAR(80) NOT NULL CHECK(char_length(label) BETWEEN 1 AND 80),
 position SMALLINT NOT NULL CHECK(position BETWEEN 0 AND 7),
 is_correct BOOLEAN NOT NULL DEFAULT FALSE,
 UNIQUE(poll_id,position),
 UNIQUE(id,poll_id)
);
CREATE TABLE IF NOT EXISTS social_poll_votes (
 poll_id UUID NOT NULL REFERENCES social_polls(id) ON DELETE CASCADE,
 option_id UUID NOT NULL,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(poll_id,option_id,user_id),
 FOREIGN KEY(option_id,poll_id) REFERENCES social_poll_options(id,poll_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS social_poll_votes_user_idx ON social_poll_votes(user_id,poll_id);
CREATE INDEX IF NOT EXISTS social_poll_votes_poll_idx ON social_poll_votes(poll_id,option_id);
INSERT INTO schema_migrations(version) VALUES('032_ethio_social_polls_quizzes') ON CONFLICT(version) DO NOTHING;
