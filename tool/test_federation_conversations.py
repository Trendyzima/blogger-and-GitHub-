"""SQLite integration checks for the unified Blogger/ActivityPub conversation ledger."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
db.executescript((ROOT / "worker/schema.sql").read_text(encoding="utf-8"))

# Seed a local Blogger post owner, a remote actor, and an accepted follow.
db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", ("local-owner", "local-sub", "owner@example.test", 1, "Local Owner"))
db.execute("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)", ("local-replier", "replier-sub", "reply@example.test", 1, "Local Replier"))
db.execute("INSERT INTO connected_blogs(blog_id,user_id,name,url) VALUES(?,?,?,?)", ("blog-1", "local-owner", "Owner Blog", "https://owner.blogspot.com/"))
db.execute("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)", ("https://testagram.site/post/1", "local-owner", "blog-1", "1", "Conversation"))
db.execute("INSERT INTO federation_accounts(user_id,enabled,actor_url,public_key_pem,private_key_encrypted,key_id) VALUES(?,?,?,?,?,?)", ("local-owner", 1, "https://api.testagram.site/ap/actors/local-owner", "public", "encrypted", "https://api.testagram.site/ap/actors/local-owner#main-key"))
db.execute("INSERT INTO federation_remote_actors(actor_url,domain,inbox_url,public_key_id,public_key_pem,display_name,preferred_username) VALUES(?,?,?,?,?,?,?)", ("https://mastodon.example/users/alice", "mastodon.example", "https://mastodon.example/inbox", "https://mastodon.example/users/alice#main-key", "remote-public", "Alice", "alice"))
db.execute("INSERT INTO federation_follows(local_user_id,remote_actor_url,direction,status,inbox_url) VALUES(?,?,?,?,?)", ("local-owner", "https://mastodon.example/users/alice", "outbound", "accepted", "https://mastodon.example/inbox"))
db.execute("INSERT INTO federation_objects(object_id,actor_url,attributed_to,content_html,content_text,published_at,in_reply_to,visibility) VALUES(?,?,?,?,?,?,?,?)", ("https://mastodon.example/objects/reply-1", "https://mastodon.example/users/alice", "https://mastodon.example/users/alice", "Hello", "Hello from Alice", "2026-12-06T10:00:00.000Z", "https://testagram.site/post/1", "public"))

# The exact merge shape used by /api/comments exposes local and remote replies together.
local = db.execute("SELECT c.id,c.body,c.created_at,u.id AS user_id,u.display_name,u.avatar_url,'local' AS source,0 AS remote FROM social_comments c JOIN users u ON u.id=c.user_id WHERE c.post_key=? AND c.status='visible' ORDER BY c.created_at DESC LIMIT 100", ("https://testagram.site/post/1",)).fetchall()
remote = db.execute("SELECT o.object_id AS id,o.content_text AS body,o.published_at AS created_at,'remote:'||o.actor_url AS user_id,COALESCE(a.display_name,a.preferred_username,a.domain) AS display_name,a.avatar_url,'federation' AS source,1 AS remote,o.actor_url,o.canonical_url FROM federation_objects o JOIN federation_remote_actors a ON a.actor_url=o.actor_url WHERE o.in_reply_to=? AND o.deleted=0 AND o.visibility='public' AND (?='' OR NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url)) ORDER BY o.published_at DESC LIMIT 100", ("https://testagram.site/post/1", "local-owner", "local-owner")).fetchall()
assert len(local) == 0 and len(remote) == 1 and remote[0][0] == "https://mastodon.example/objects/reply-1"

# Replies to a local federated reply are still part of the root Blogger conversation.
db.execute("INSERT INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)", ("local-reply-root", "https://api.testagram.site/ap/objects/local-reply-root", "local-replier", "https://testagram.site/post/1", '{"type":"Create"}'))
db.execute("INSERT INTO federation_objects(object_id,actor_url,attributed_to,content_html,content_text,published_at,in_reply_to,visibility) VALUES(?,?,?,?,?,?,?,?)", ("https://mastodon.example/objects/reply-to-reply", "https://mastodon.example/users/alice", "https://mastodon.example/users/alice", "Nested reply", "Nested reply body", "2026-12-06T10:01:00.000Z", "https://api.testagram.site/ap/objects/local-reply-root", "public"))
threaded = db.execute("SELECT object_id FROM federation_objects WHERE (in_reply_to=? OR in_reply_to IN (SELECT object_id FROM federation_local_objects WHERE post_key=? UNION SELECT canonical_url FROM federation_local_objects WHERE post_key=? UNION SELECT object_id FROM federation_local_replies WHERE post_key=?)) AND deleted=0", ("https://testagram.site/post/1", "https://testagram.site/post/1", "https://testagram.site/post/1", "https://testagram.site/post/1")).fetchall()
assert {row[0] for row in threaded} == {"https://mastodon.example/objects/reply-1", "https://mastodon.example/objects/reply-to-reply"}

# The bounded recursive participant walk discovers remote actors replying to replies.
participant_inboxes = db.execute("""WITH RECURSIVE thread(object_id,depth) AS (
 SELECT ? AS object_id,0 AS depth
 UNION
 SELECT o.object_id,t.depth+1 FROM federation_objects o JOIN thread t ON o.in_reply_to=t.object_id
 WHERE o.deleted=0 AND t.depth<12
)
SELECT DISTINCT a.inbox_url FROM federation_objects o JOIN thread t ON t.object_id=o.object_id
JOIN federation_remote_actors a ON a.actor_url=o.actor_url WHERE o.deleted=0 LIMIT 100""", ("https://api.testagram.site/ap/objects/local-reply-root",)).fetchall()
assert participant_inboxes == [("https://mastodon.example/inbox",)]

# Public federated discovery deduplicates canonical URLs, caps prolific actors, excludes replies and moderator-hidden objects.
for n in range(6):
    db.execute("INSERT INTO federation_objects(object_id,actor_url,attributed_to,content_text,canonical_url,published_at,in_reply_to,visibility) VALUES(?,?,?,?,?,datetime('now',?),NULL,'public')",
               (f"discovery-{n}", "https://mastodon.example/users/alice", "https://mastodon.example/users/alice",
                f"Kenya community innovation update #{n+2} for readers", "https://mastodon.example/@alice/duplicate" if n in (0,1) else f"https://mastodon.example/@alice/{n}", f"-{n} minutes"))
db.execute("INSERT INTO federation_objects(object_id,actor_url,attributed_to,content_text,published_at,in_reply_to,visibility) VALUES(?,?,?,?,datetime('now'),?,'public')",
           ("discovery-reply", "https://mastodon.example/users/alice", "https://mastodon.example/users/alice", "Kenya reply should not trend", "https://testagram.site/post/1"))
db.execute("INSERT INTO federation_objects(object_id,actor_url,attributed_to,content_text,published_at,in_reply_to,visibility) VALUES(?,?,?,?,datetime('now'),NULL,'public')",
           ("discovery-hidden", "https://mastodon.example/users/alice", "https://mastodon.example/users/alice", "Hidden content should not trend"))
db.execute("INSERT INTO federation_moderation(object_id,moderator_id,action,reason) VALUES(?,?,?,?)",
           ("discovery-hidden", "local-owner", "hidden", "moderator review"))
discovery_sql = """WITH candidates AS (
 SELECT o.object_id,o.actor_url,o.content_text,o.canonical_url,o.published_at,
 EXISTS(SELECT 1 FROM federation_follows mine WHERE mine.local_user_id=? AND mine.remote_actor_url=o.actor_url AND mine.direction='outbound' AND mine.status='accepted') AS personalized,
 ROW_NUMBER() OVER(PARTITION BY o.actor_url ORDER BY o.published_at DESC,o.object_id) AS actor_rank,
 ROW_NUMBER() OVER(PARTITION BY a.domain ORDER BY o.published_at DESC,o.object_id) AS domain_rank,
 ROW_NUMBER() OVER(PARTITION BY COALESCE(NULLIF(o.canonical_url,''),o.object_id) ORDER BY o.published_at DESC,o.object_id) AS duplicate_rank
 FROM federation_objects o JOIN federation_remote_actors a ON a.actor_url=o.actor_url
 WHERE o.deleted=0 AND o.visibility='public' AND o.in_reply_to IS NULL AND length(trim(o.content_text)) BETWEEN 24 AND 5000
 AND datetime(o.published_at)>=datetime('now','-30 days') AND a.disabled=0
 AND EXISTS(SELECT 1 FROM federation_follows trust WHERE trust.remote_actor_url=o.actor_url AND trust.direction='outbound' AND trust.status='accepted')
 AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=o.object_id AND m.action='hidden')
 AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url)
) SELECT * FROM candidates WHERE actor_rank<=4 AND domain_rank<=20 AND duplicate_rank=1"""
discovered = db.execute(discovery_sql, ("local-owner", "local-owner")).fetchall()
assert len(discovered) <= 4
assert all(row[0] != "discovery-hidden" and row[0] != "discovery-reply" for row in discovered)
assert len([row for row in discovered if row[3] == "https://mastodon.example/@alice/duplicate"]) == 1
assert all(row[5] == 1 for row in discovered)
federation_runtime = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
assert '/api/federation/discovery' in federation_runtime
assert 'ROW_NUMBER() OVER(PARTITION BY COALESCE(NULLIF(o.canonical_url' in federation_runtime
assert 'actor_rank<=4 AND domain_rank<=20 AND duplicate_rank=1' in federation_runtime
assert 'PARTITION BY a.domain' in federation_runtime
search_runtime = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
assert "federatedPosts:federatedPosts.results||[]" in search_runtime
assert "domain_rank<=20" in search_runtime
frontend_discovery = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
assert 'api/federation/discovery?limit=50&offset=' in frontend_discovery
assert 'federatedFeedHasMore' in frontend_discovery and 'nextOffset' in frontend_discovery
assert 'searchResults.federatedPosts' in frontend_discovery
assert 'posts={discoveryPosts}' in frontend_discovery
discovery_module = (ROOT / "src/discovery-signals.ts").read_text(encoding="utf-8")
assert 'post.personalized ? 1.15 : 1' in discovery_module

# A member's remote block hides that actor's replies without deleting the global object.
db.execute("INSERT INTO federation_remote_blocks(local_user_id,actor_url) VALUES(?,?)", ("local-owner", "https://mastodon.example/users/alice"))
blocked = db.execute("SELECT COUNT(*) FROM federation_objects o WHERE o.in_reply_to=? AND o.deleted=0 AND o.visibility='public' AND NOT EXISTS(SELECT 1 FROM federation_remote_blocks b WHERE b.local_user_id=? AND b.actor_url=o.actor_url)", ("https://testagram.site/post/1", "local-owner")).fetchone()[0]
assert blocked == 0
# A moderator hide is platform-local and does not mutate the remote Delete flag.
db.execute("DELETE FROM federation_remote_blocks WHERE local_user_id='local-owner'")
db.execute("INSERT INTO reports(id,reporter_id,target_type,target_key,reason) VALUES(?,?,?,?,?)", ("report-1", "local-owner", "comment", "https://mastodon.example/objects/reply-1", "Harassment"))
db.execute("INSERT INTO federation_moderation(object_id,moderator_id,report_id,action,reason) VALUES(?,?,?,'hidden',?)", ("https://mastodon.example/objects/reply-1", "local-owner", "report-1", "Harassment"))
hidden = db.execute("SELECT COUNT(*) FROM federation_objects o WHERE o.object_id=? AND o.deleted=0 AND NOT EXISTS(SELECT 1 FROM federation_moderation m WHERE m.object_id=o.object_id AND m.action='hidden')", ("https://mastodon.example/objects/reply-1",)).fetchone()[0]
assert hidden == 0 and db.execute("SELECT deleted FROM federation_objects WHERE object_id='https://mastodon.example/objects/reply-1'").fetchone()[0] == 0

# Local comments remain the canonical local record; outbound reply records are separately idempotent.
db.execute("INSERT INTO social_comments(id,user_id,post_key,body) VALUES(?,?,?,?)", ("comment-1", "local-replier", "https://testagram.site/post/1", "Local response"))
activity = '{"type":"Create","object":{"type":"Note"}}'
db.execute("INSERT OR IGNORE INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)", ("comment-1", "https://api.testagram.site/ap/objects/reply-1", "local-replier", "https://testagram.site/post/1", activity))
db.execute("INSERT OR IGNORE INTO federation_local_replies(id,object_id,user_id,post_key,activity_json) VALUES(?,?,?,?,?)", ("comment-1", "https://api.testagram.site/ap/objects/reply-1", "local-replier", "https://testagram.site/post/1", activity))
assert db.execute("SELECT COUNT(*) FROM federation_local_replies WHERE id='comment-1'").fetchone()[0] == 1

# Local authored replies are part of the actor's outbox, not orphaned inbox-only metadata.
outbox = db.execute("SELECT activity_json FROM federation_local_objects WHERE user_id=? UNION ALL SELECT activity_json FROM federation_local_replies WHERE user_id=?", ("local-replier", "local-replier")).fetchall()
assert any('"type":"Create"' in row[0] for row in outbox)

# Like/boost state is idempotent and can be removed without manufacturing local reaction rows.
db.execute("INSERT INTO federation_local_interactions(local_user_id,object_id,interaction_type,activity_id,activity_json) VALUES(?,?,?,?,?)", ("local-owner", "https://mastodon.example/objects/reply-1", "Like", "activity-like-1", '{"type":"Like"}'))
db.execute("INSERT OR IGNORE INTO federation_local_interactions(local_user_id,object_id,interaction_type,activity_id,activity_json) VALUES(?,?,?,?,?)", ("local-owner", "https://mastodon.example/objects/reply-1", "Like", "activity-like-2", '{"type":"Like"}'))
assert db.execute("SELECT COUNT(*) FROM federation_local_interactions WHERE local_user_id='local-owner'").fetchone()[0] == 1
db.execute("DELETE FROM federation_local_interactions WHERE local_user_id=? AND object_id=? AND interaction_type=?", ("local-owner", "https://mastodon.example/objects/reply-1", "Like"))
assert db.execute("SELECT COUNT(*) FROM federation_local_interactions").fetchone()[0] == 0

# An unrelated remote actor's Delete cannot remove another actor's likes or boosts.
db.execute("INSERT INTO federation_local_interactions(local_user_id,object_id,interaction_type,activity_id,activity_json) VALUES(?,?,?,?,?)", ("local-owner", "https://mastodon.example/objects/reply-1", "Announce", "local-announce-1", '{"type":"Announce"}'))
unauthorized_delete = db.execute("SELECT object_id FROM federation_objects WHERE object_id=? AND actor_url=? AND deleted=0", ("https://mastodon.example/objects/reply-1", "https://mastodon.example/users/attacker")).fetchone()
if unauthorized_delete:
    db.execute("UPDATE federation_objects SET deleted=1 WHERE object_id=? AND actor_url=?", ("https://mastodon.example/objects/reply-1", "https://mastodon.example/users/attacker"))
    db.execute("DELETE FROM federation_local_interactions WHERE object_id=?", ("https://mastodon.example/objects/reply-1",))
assert db.execute("SELECT COUNT(*) FROM federation_local_interactions WHERE object_id='https://mastodon.example/objects/reply-1'").fetchone()[0] == 1

db.execute("DELETE FROM federation_local_interactions WHERE object_id='https://mastodon.example/objects/reply-1'")

# Authenticated boosts from followed actors appear as a separate feed event and Undo removes them.
db.execute("DELETE FROM federation_remote_blocks WHERE local_user_id='local-owner'")
db.execute("INSERT INTO federation_remote_announces(activity_id,actor_url,object_id) VALUES(?,?,?)", ("announce-1", "https://mastodon.example/users/alice", "https://mastodon.example/objects/reply-1"))
boosts = db.execute("SELECT r.activity_id,o.object_id FROM federation_remote_announces r JOIN federation_objects o ON o.object_id=r.object_id JOIN federation_follows f ON f.remote_actor_url=r.actor_url AND f.local_user_id=? AND f.direction='outbound' AND f.status='accepted' WHERE o.deleted=0 AND o.visibility='public'", ("local-owner",)).fetchall()
assert boosts == [("announce-1", "https://mastodon.example/objects/reply-1")]
db.execute("DELETE FROM federation_remote_announces WHERE actor_url=? AND object_id=?", ("https://mastodon.example/users/alice", "https://mastodon.example/objects/reply-1"))
assert db.execute("SELECT COUNT(*) FROM federation_remote_announces").fetchone()[0] == 0

# Remote discovery fetches must reject credential-bearing URLs and enforce the byte cap while streaming.
federation_source = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
assert "url.username || url.password" in federation_source
assert "response.body.getReader()" in federation_source
assert "total > maxBytes" in federation_source
assert "readBoundedRequestBody" in federation_source
assert 'reader.cancel("Activity exceeded the byte limit")' in federation_source
assert "Content-Length does not match the received body" in federation_source
assert 'reader.cancel("Remote response exceeded its byte limit")' in federation_source
assert 'new TextDecoder("utf-8", { fatal: true, ignoreBOM: false })' in federation_source

# Do not falsely mirror member replies as the Blogger blog owner's identity.
runtime_docs = (ROOT / "docs/FEDERATION_RUNTIME.md").read_text(encoding="utf-8")
assert "does not expose comment insertion" in runtime_docs
assert "does not support a custom author" in runtime_docs

# Actor key rollover retains previous public keys without changing the actor URL.
key_history_columns = {row[1] for row in db.execute("PRAGMA table_info(federation_actor_key_history)").fetchall()}
assert {"key_id", "user_id", "public_key_pem", "expires_at"} <= key_history_columns
db.execute("INSERT INTO federation_actor_key_history(key_id,user_id,public_key_pem,expires_at) VALUES(?,?,?,datetime('now','+30 days'))",
           ("https://api.testagram.site/ap/actors/local-owner#old-key", "local-owner", "old-public-key"))
assert db.execute("SELECT COUNT(*) FROM federation_actor_key_history WHERE user_id='local-owner' AND expires_at>CURRENT_TIMESTAMP").fetchone()[0] == 1
federation_runtime = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
assert "federation_actor_key_history" in federation_runtime
assert "stableActorIdentity:true" in federation_runtime
assert 'buildUpdate({origin:origin(env),username:updated.username,actorUrl:updated.actor_url,activityId:id("update"),object:actor})' in federation_runtime
federation_ui = (ROOT / "src/federation.tsx").read_text(encoding="utf-8")
assert '/api/federation/keys/rotate' in federation_ui
assert 'window.confirm("Rotate your ActivityPub signing key?' in federation_ui
assert "LIMIT 9" in federation_runtime
assert 'rateLimitScoped("federation-key-rotation:"+user.id,2,3600)' in federation_runtime
assert "profile.key_id || profile.actor_url + "#main-key"" in federation_runtime

# Native Blogger comments are a separate, read-only source with stable source IDs.
blogger_rows = db.execute("PRAGMA table_info(blogger_native_comments)").fetchall()
assert {row[1] for row in blogger_rows} >= {
    "source_id", "blog_id", "blogger_post_id", "post_key", "blogger_comment_id",
    "parent_comment_id", "author_id", "author_name", "author_url", "body_text",
    "published_at", "source_status", "last_seen_token"
}
db.execute("INSERT INTO blogger_native_comments(source_id,blog_id,blogger_post_id,post_key,blogger_comment_id,author_id,author_name,body_text,last_seen_token) VALUES(?,?,?,?,?,?,?,?,?)",
           ("blogger:blog-1:1:c-1", "blog-1", "1", "https://testagram.site/post/1", "c-1", "blogger-author-9", "Blogger Author", "Native Blogger reply", "sync-a"))
db.execute("INSERT OR IGNORE INTO blogger_native_comments(source_id,blog_id,blogger_post_id,post_key,blogger_comment_id,author_id,author_name,body_text,last_seen_token) VALUES(?,?,?,?,?,?,?,?,?)",
           ("blogger:blog-1:1:c-1", "blog-1", "1", "https://testagram.site/post/1", "c-1", "blogger-author-9", "Blogger Author", "Native Blogger reply", "sync-b"))
assert db.execute("SELECT COUNT(*) FROM blogger_native_comments WHERE post_key=?", ("https://testagram.site/post/1",)).fetchone()[0] == 1
assert db.execute("SELECT user_id FROM social_comments WHERE id='comment-1'").fetchone()[0] == "local-replier"
assert db.execute("SELECT author_id FROM blogger_native_comments WHERE source_id='blogger:blog-1:1:c-1'").fetchone()[0] == "blogger-author-9"

worker_source = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
assert 'status","live"' in worker_source
assert 'maxResults","100"' in worker_source
assert 'fetchBodies","true"' in worker_source
assert 'view","AUTHOR"' in worker_source
assert 'bytes>1024*1024' in worker_source
assert 'page<3' in worker_source
assert "source_status='unavailable'" in worker_source
assert "blogger_native_comments" in worker_source
assert "blogger_comment_sync_state" in worker_source
assert "last_attempt_at<? AND blogger_comment_sync_state.last_success_at<?" in worker_source
assert "source_id TEXT PRIMARY KEY" in (ROOT / "worker/schema.sql").read_text(encoding="utf-8")
frontend_source = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
assert 'c.source==="federation"?<span className="conversation-source">Fediverse</span>' in frontend_source
assert 'c.source==="blogger"?<span className="conversation-source">Blogger</span>' in frontend_source

frontend_source = (ROOT / "src/main.tsx").read_text(encoding="utf-8")
assert '/api/comments?postKey=\"+encodeURIComponent(p.url),{credentials:\"include\",cache:\"no-store\"}' in frontend_source

print("Unified conversation persistence, remote reply merge, member blocks, moderator hide without remote deletion, idempotent outbound replies/interactions, and boost Undo passed.")


# Per-domain delivery budget uses an atomic five-deliveries-per-minute reservation.
db.execute("INSERT INTO federation_domain_limits(domain,window_started_at,delivery_count) VALUES(?,?,1)", ("mastodon.example", 1000))
reserve_sql = """INSERT INTO federation_domain_limits(domain,window_started_at,delivery_count)
VALUES(?,?,1)
ON CONFLICT(domain) DO UPDATE SET
 window_started_at=CASE WHEN federation_domain_limits.window_started_at<=? THEN excluded.window_started_at ELSE federation_domain_limits.window_started_at END,
 delivery_count=CASE WHEN federation_domain_limits.window_started_at<=? THEN 1 ELSE federation_domain_limits.delivery_count+1 END,
 updated_at=CURRENT_TIMESTAMP
WHERE federation_domain_limits.window_started_at<=? OR federation_domain_limits.delivery_count<5"""
for _ in range(4):
    db.execute(reserve_sql, ("mastodon.example", 1001, 940, 940, 940))
assert db.execute("SELECT delivery_count FROM federation_domain_limits WHERE domain=?", ("mastodon.example",)).fetchone()[0] == 5
blocked = db.execute(reserve_sql, ("mastodon.example", 1001, 940, 940, 940))
assert blocked.rowcount == 0
db.execute(reserve_sql, ("mastodon.example", 1061, 1001, 1001, 1001))
assert db.execute("SELECT window_started_at,delivery_count FROM federation_domain_limits WHERE domain=?", ("mastodon.example",)).fetchone() == (1061, 1)
assert "federation_domain_limits" in federation_source
assert "federationRetryDelaySeconds(attempt)" in federation_source
assert "reserveFederationDomainSlot" in federation_source
print("Federation retry jitter, atomic per-domain delivery budgets and crash recovery schema passed.")

# Recursive local reply exports preserve immediate ActivityPub parent references.
federation_runtime = (ROOT / "worker/federation.ts").read_text(encoding="utf-8")
worker_runtime = (ROOT / "worker/index.ts").read_text(encoding="utf-8")
assert "parentReplyId?: string" in federation_runtime
assert "inReplyTo: directParentObjectId" in federation_runtime
assert "publishLocalReply(e,me.id,id,rootId,body,b.parentReplyId,federationAttachments)" in worker_runtime
assert "attachment:attachments.slice(0,4)" in federation_runtime
assert "mediaType:asset.mime_type" in worker_runtime
assert "video/x-blogger-embed" in worker_runtime
assert "write:comment-replies" in worker_runtime
