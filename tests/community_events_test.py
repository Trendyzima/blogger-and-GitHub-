import pathlib
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = (ROOT / "worker" / "schema.sql").read_text()
MIGRATION = (ROOT / "worker" / "migrations" / "20261209_community_events.sql").read_text()
WORKER = (ROOT / "worker" / "index.ts").read_text()
COMPONENT = (ROOT / "src" / "community-events.tsx").read_text()


class CommunityEventsTests(unittest.TestCase):
    def test_fresh_schema_and_upgrade_migration_define_same_event_tables(self):
        for sql in (SCHEMA, MIGRATION):
            self.assertIn("CREATE TABLE IF NOT EXISTS community_events", sql)
            self.assertIn("CREATE TABLE IF NOT EXISTS community_event_rsvps", sql)
            self.assertIn("CHECK(status IN ('active','cancelled'))", sql)
            self.assertIn("CHECK(status IN ('going','interested'))", sql)
            self.assertIn("PRIMARY KEY(event_id,user_id)", sql)
            self.assertIn("idx_community_event_rsvps_attendees", sql)

    def test_migration_executes_and_enforces_unique_rsvp_and_status(self):
        db = sqlite3.connect(":memory:")
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE communities(id TEXT PRIMARY KEY);")
        db.executescript(MIGRATION)
        db.execute("INSERT INTO users(id) VALUES('u1')")
        db.execute("INSERT INTO communities(id) VALUES('c1')")
        db.execute("INSERT INTO community_events(id,community_id,creator_id,title,starts_at) VALUES('e1','c1','u1','Meetup','2030-01-01T10:00:00.000Z')")
        db.execute("INSERT INTO community_event_rsvps(event_id,user_id,status) VALUES('e1','u1','going')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO community_event_rsvps(event_id,user_id,status) VALUES('e1','u1','interested')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO community_event_rsvps(event_id,user_id,status) VALUES('e1','missing','going')")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO community_event_rsvps(event_id,user_id,status) VALUES('e1','u1','maybe')")
        db.close()

    def test_event_reads_and_writes_enforce_membership_and_private_visibility(self):
        self.assertIn('if(community.privacy==="private"&&!member)return json({error:"Membership required"},403)', WORKER)
        self.assertIn('if(!member)return json({error:"Join this community before hosting an event"},403)', WORKER)
        self.assertIn('if(!member)return json({error:"Join this community before responding to an event"},403)', WORKER)
        self.assertIn("community_bans WHERE community_id=? AND user_id=?", WORKER)
        self.assertIn('if(!member)return json({error:"Join this community to view event attendees"},403)', WORKER)

    def test_private_communities_are_not_discoverable_to_nonmembers(self):
        start = WORKER.index('if(p==="/api/communities"&&r.method==="GET"){')
        end = WORKER.index('if(p==="/api/communities"&&r.method==="POST"){', start)
        directory = WORKER[start:end]
        self.assertIn("c.privacy='public' AND ?=0", directory)
        self.assertNotIn("c.privacy='private' AND ?=0", directory)
        self.assertIn("EXISTS(SELECT 1 FROM community_members", directory)
        self.assertIn("mine?1:0,me?.id||null", directory)

    def test_event_creation_validates_dates_capacity_urls_and_rate_limits(self):
        self.assertIn('write:community-event', WORKER)
        self.assertIn("startMs<=Date.now()", WORKER)
        self.assertIn("endMs<=startMs", WORKER)
        self.assertIn("capacity<2||capacity>100000", WORKER)
        self.assertIn('parsed.protocol!=="https:"', WORKER)
        self.assertIn('generalAudienceTextAllowed(title+\" \"+description)', WORKER)

    def test_rsvp_capacity_is_checked_in_the_write_statement(self):
        self.assertIn("INSERT INTO community_event_rsvps(event_id,user_id,status) SELECT", WORKER)
        self.assertIn("user_id<>?", WORKER)
        self.assertIn("This event has reached its RSVP capacity", WORKER)
        self.assertIn("?='interested'", WORKER)
        self.assertIn("write:community-event-rsvp", WORKER)
        self.assertIn("RSVPs are closed because this event has already started", WORKER)

    def test_event_cancellation_is_limited_to_host_or_moderator_and_audited(self):
        self.assertIn('event.creator_id===me.id||await hasCommunityPermission(e,event.community_id,me.id,"moderate_content")', WORKER)
        self.assertIn("'event_cancelled'", WORKER)

    def test_frontend_supports_hosting_rsvps_online_links_and_past_events(self):
        for token in ("Host an event", "Publish event", "I'm going", "Interested", "Join online", "Past events", "/api/communities/events/rsvp", "/api/communities/events/manage", "See who’s going", "/api/communities/events/attendees"):
            self.assertIn(token, COMPONENT)


if __name__ == "__main__":
    unittest.main()
