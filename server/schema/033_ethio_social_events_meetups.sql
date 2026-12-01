-- Events and meetups for Ethio Social.
CREATE TABLE IF NOT EXISTS social_events (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 organizer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title VARCHAR(120) NOT NULL CHECK(char_length(title) BETWEEN 5 AND 120),
 description VARCHAR(1000) NOT NULL DEFAULT '',
 event_type VARCHAR(10) NOT NULL CHECK(event_type IN('online','in_person')),
 venue VARCHAR(200),
 online_url TEXT,
 starts_at TIMESTAMPTZ NOT NULL,
 ends_at TIMESTAMPTZ NOT NULL,
 timezone VARCHAR(80) NOT NULL DEFAULT 'UTC',
 capacity INTEGER CHECK(capacity IS NULL OR capacity BETWEEN 1 AND 50000),
 visibility VARCHAR(10) NOT NULL DEFAULT 'public' CHECK(visibility IN('public','followers')),
 status VARCHAR(12) NOT NULL DEFAULT 'scheduled' CHECK(status IN('scheduled','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(ends_at>starts_at),
 CHECK((event_type='in_person' AND venue IS NOT NULL AND online_url IS NULL) OR (event_type='online' AND venue IS NULL))
);
CREATE INDEX IF NOT EXISTS social_events_upcoming_idx ON social_events(starts_at) WHERE status='scheduled';
CREATE INDEX IF NOT EXISTS social_events_organizer_idx ON social_events(organizer_id,starts_at DESC);
CREATE TABLE IF NOT EXISTS social_event_rsvps (
 event_id UUID NOT NULL REFERENCES social_events(id) ON DELETE CASCADE,
 user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 response VARCHAR(10) NOT NULL CHECK(response IN('going','interested')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(event_id,user_id)
);
CREATE INDEX IF NOT EXISTS social_event_rsvps_user_idx ON social_event_rsvps(user_id,event_id);
INSERT INTO schema_migrations(version) VALUES('033_ethio_social_events_meetups') ON CONFLICT(version) DO NOTHING;
