-- Social post polls and quizzes: one vote per member per poll.
CREATE TABLE IF NOT EXISTS social_post_polls (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 post_id UUID NOT NULL UNIQUE REFERENCES social_posts(id) ON DELETE CASCADE,
 kind VARCHAR(8) NOT NULL CHECK (kind IN ('poll','quiz')),
 question VARCHAR(180) NOT NULL CHECK (char_length(question) BETWEEN 3 AND 180),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS social_post_poll_options (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 poll_id UUID NOT NULL REFERENCES social_post_polls(id) ON DELETE CASCADE,
 label VARCHAR(120) NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
 position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 5),
 is_correct BOOLEAN NOT NULL DEFAULT false,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(poll_id,position),
 UNIQUE(id,poll_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS social_post_poll_one_correct_idx ON social_post_poll_options(poll_id) WHERE is_correct=true;
CREATE TABLE IF NOT EXISTS social_post_poll_votes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 poll_id UUID NOT NULL REFERENCES social_post_polls(id) ON DELETE CASCADE,
 option_id UUID NOT NULL,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(poll_id,user_id),
 FOREIGN KEY(option_id,poll_id) REFERENCES social_post_poll_options(id,poll_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS social_post_poll_votes_option_idx ON social_post_poll_votes(poll_id,option_id);
INSERT INTO schema_migrations(version) VALUES('032_ethio_social_post_polls_quizzes') ON CONFLICT(version) DO NOTHING;
