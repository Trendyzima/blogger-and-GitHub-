-- Community events and RSVP participation.
CREATE TABLE IF NOT EXISTS community_events(
 id TEXT PRIMARY KEY,
 community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
 creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 starts_at TEXT NOT NULL,
 ends_at TEXT,
 timezone TEXT NOT NULL DEFAULT 'UTC',
 location TEXT NOT NULL DEFAULT '',
 meeting_url TEXT,
 capacity INTEGER CHECK(capacity IS NULL OR capacity>=2),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_events_schedule
 ON community_events(community_id,status,starts_at);
CREATE TABLE IF NOT EXISTS community_event_rsvps(
 event_id TEXT NOT NULL REFERENCES community_events(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('going','interested')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(event_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_community_event_rsvps_attendees
 ON community_event_rsvps(event_id,status,created_at);
