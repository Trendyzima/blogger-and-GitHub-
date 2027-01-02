import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../worker/migrations/20261229_ephemeral_stories.sql");
const archiveMigration = read("../worker/migrations/20261229_story_archive.sql");
const schema = read("../worker/schema.sql");
const worker = read("../worker/index.ts");
const client = read("../src/stories.tsx");
const app = read("../src/main.tsx");
const packageJson = JSON.parse(read("../package.json"));

test("Stories are separate, expiring D1 records with bounded audience values", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS stories/);
  assert.match(migration, /CHECK\(audience IN \('public','followers'\)\)/);
  assert.match(migration, /expires_at TEXT NOT NULL/);
  assert.match(migration, /CHECK\(length\(body\) > 0 OR media_asset_id IS NOT NULL\)/);
  assert.match(migration, /CHECK\(audience = 'public' OR media_asset_id IS NULL\)/);
  assert.match(worker, /mediaAssetId/);
  assert.match(worker, /Followers-only Stories are text-only because Blogger-hosted media is publicly reachable/);
  assert.match(client, /Attach verified Blogger media/);
  assert.match(client, /privateProfile = false/);
  assert.match(app, /privateProfile=\{!!accountUser\?\.isPrivate\}/);
  assert.match(client, /active\.mime_type\?\.startsWith\("image\/"\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS story_views/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS story_reactions/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS stories/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS story_views/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS story_reactions/);
});

test("Story reads enforce follow-only audience and bilateral block exclusions", () => {
  assert.match(worker, /s\.audience='followers'.{0,180}FROM follows f WHERE f\.follower_id=\? AND f\.followed_id=s\.user_id/s);
  assert.match(worker, /FROM user_blocks b WHERE \(b\.blocker_id=\? AND b\.blocked_id=s\.user_id\) OR \(b\.blocker_id=s\.user_id AND b\.blocked_id=\?\)/);
  assert.match(worker, /s\.expires_at>CURRENT_TIMESTAMP/);
  assert.match(worker, /member_profile_controls privacy WHERE privacy\.user_id=s\.user_id AND privacy\.is_private=1/);
});

test("Story creation is authenticated, rate limited, bounded and capped per creator", () => {
  assert.match(worker, /write:story",10,60,me\.id/);
  assert.match(worker, /readBoundedRequestBody\(r,8\*1024\)/);
  assert.match(worker, /body\.length>2000/);
  assert.match(worker, /INSERT INTO stories\(id,user_id,body,media_asset_id,audience,expires_at\) SELECT \?,\?,\?,\?,\?,datetime\('now','\+24 hours'\) WHERE \(SELECT COUNT\(\*\) FROM stories WHERE user_id=\? AND status='active' AND expires_at>CURRENT_TIMESTAMP\)<20/);
  assert.match(worker, /datetime\('now','\+24 hours'\)/);
});

test("Story viewer lists are owner-only, rate-limited, block-aware and cursor-paginated", () => {
  assert.match(worker, /story-viewers-read:/);
  assert.match(worker, /SELECT id FROM stories WHERE id=\? AND user_id=\? AND status='active' AND expires_at>CURRENT_TIMESTAMP/);
  assert.match(worker, /viewer limit must be an integer between 1 and 50/i);
  assert.match(worker, /sv\.viewed_at<\? OR \(sv\.viewed_at=\? AND sv\.viewer_id<\?\)/);
  assert.match(worker, /ORDER BY sv\.viewed_at DESC,sv\.viewer_id DESC LIMIT \?/);
  assert.match(worker, /FROM user_blocks b WHERE \(b\.blocker_id=\? AND b\.blocked_id=sv\.viewer_id\) OR \(b\.blocker_id=sv\.viewer_id AND b\.blocked_id=\?\)/);
  assert.match(worker, /next_cursor:/);
});

test("Story owners can open a responsive, cursor-paginated viewer list", () => {
  assert.match(worker, /story-viewers-read:/);
  assert.match(worker, /SELECT id FROM stories WHERE id=\? AND user_id=\? AND status='active' AND expires_at>CURRENT_TIMESTAMP/);
  assert.match(worker, /viewer limit must be an integer between 1 and 50/i);
  assert.match(worker, /sv\.viewed_at<\? OR \(sv\.viewed_at=\? AND sv\.viewer_id<\?\)/);
  assert.match(worker, /ORDER BY sv\.viewed_at DESC,sv\.viewer_id DESC LIMIT \?/);
  assert.match(worker, /FROM user_blocks b WHERE \(b\.blocker_id=\? AND b\.blocked_id=sv\.viewer_id\) OR \(b\.blocker_id=sv\.viewer_id AND b\.blocked_id=\?\)/);
  assert.match(worker, /viewers:page\.map/);
  assert.match(worker, /viewerId\.length>128/);
  assert.match(worker, /viewerId\.includes\("\\n"\)/);
  assert.match(worker, /has_more:\(rows\.results\|\|\[\]\)\.length>limit/);
  assert.match(client, /\/api\/stories\//);
  assert.match(client, /\/viewers\?/);
  assert.match(client, /Story viewers/);
  assert.match(client, /Your Story archive/);
  assert.match(client, /\/api\/stories\/archive/);
  assert.match(client, /Only you can see Stories saved here/);
  assert.match(client, /method: "POST", body: JSON.stringify\(\{ storyId: story.id \}\)/);
  assert.match(client, /Load more viewers/);
  assert.match(client, /active\.user_id === accountKey/);
  assert.match(client, /viewerGeneration/);
  assert.match(readFileSync(new URL("../src/stories.css", import.meta.url), "utf8"), /\.blueski-story-viewers-overlay/);
});

test("Stories quota recovery serves only a bounded anonymous public snapshot", () => {
  const start = worker.indexOf('if(p==="/api/stories"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/stories/archive"&&r.method==="GET")', start);
  assert.ok(start >= 0 && end > start, "public Stories route boundaries found");
  const route = worker.slice(start, end);
  assert.match(route, /__testagram_cache\/stories\/public-v1/);
  assert.match(route, /classifyD1QuotaFailure\(error\)!=="rows_read"/);
  assert.match(route, /x-testagram-stories-cache":"STALE_PUBLIC"/);
  assert.match(route, /if\(!me\)\{[\s\S]{0,500}caches\.default\.put/);
  assert.match(route, /STORIES_READ_QUOTA_EXHAUSTED/);
  assert.match(route, /s\.audience='public'/);
  assert.doesNotMatch(route, /if\(me\)[\s\S]{0,500}caches\.default\.put/,
    "personalized Story responses must never enter the shared public cache");
});

test("Story detail reads and reaction removal share Main visibility and ownership policy", () => {
  assert.ok(worker.includes('if(p.match(/^\\/api\\/stories\\/'));
  assert.match(worker, /WHERE s\.id=\? AND s\.status='active' AND s\.expires_at>CURRENT_TIMESTAMP/);
  assert.match(worker, /if\(p==="\/api\/stories\/reaction"&&r\.method==="DELETE"\)/);
  assert.match(worker, /DELETE FROM story_reactions WHERE story_id=\? AND user_id=\?/);
  assert.match(worker, /You cannot remove a reaction from your own Story/);
});

test("Story views are idempotent and reactions are constrained and rate limited before writes", () => {
  assert.match(worker, /INSERT OR IGNORE INTO story_views/);
  assert.match(worker, /write:story-reaction",30,60,me\.id/);
  assert.match(migration, /reaction IN \('heart','clap','laugh','fire'\)/);
  assert.match(worker, /INSERT INTO story_reactions[\s\S]{0,260}WHERE story_reactions\.reaction<>excluded\.reaction RETURNING reaction/);
  assert.match(worker, /if\(changed\)await notifyUser\(e,story\.user_id,me\.id,"story_reaction",storyId\)/);
});

test("Story archive is opt-in, owner-scoped, rate-limited and cursor-paginated", () => {
  assert.match(archiveMigration, /CREATE TABLE IF NOT EXISTS story_archives/);
  assert.match(worker, /story-archive-read:/);
  assert.match(worker, /write:story-archive/);
  assert.match(worker, /Only your own active, unexpired Stories can be archived/);
  assert.match(worker, /sa\.user_id=\? AND s\.user_id=\?/);
  assert.match(worker, /sa\.archived_at<\? OR \(sa\.archived_at=\? AND sa\.story_id<\?\)/);
  assert.match(worker, /ORDER BY sa\.archived_at DESC,sa\.story_id DESC LIMIT \?/);
  assert.match(worker, /DELETE FROM story_archives WHERE user_id=\? AND story_id=\?/);
  assert.match(archiveMigration, /CREATE TABLE IF NOT EXISTS story_archives/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS story_archives/);
});

test("Expired Story metadata is eventually reclaimed by the bounded daily retention sweep", () => {
  assert.match(worker, /DELETE FROM stories WHERE id IN \(SELECT s\.id FROM stories s WHERE s\.expires_at<=datetime\('now','-7 days'\) AND NOT EXISTS\(SELECT 1 FROM story_archives sa WHERE sa\.story_id=s\.id\) ORDER BY s\.expires_at ASC LIMIT 250\)/);
});

test("Home uses the real Stories API component instead of grouping ordinary posts as Stories", () => {
  assert.match(client, /\/api\/stories/);
  assert.match(client, /24 hours/);
  assert.match(client, /\(!body\.trim\(\) && !selectedMediaId\)/);
  assert.match(client, /privateProfile \? "followers" : "public"/);
  assert.match(client, /disabled=\{privateProfile\}/);
  assert.match(client, /moveStory\(1\)/);
  assert.match(client, /moveStory\(-1\)/);
  assert.match(app, /StoriesPanel apiBase=\{API_BASE\}/);
  assert.doesNotMatch(app, /Community highlights[\s\S]{0,800}accountPosts/);
});

test("Stories D1 migration is explicit and is not silently run by normal build", () => {
  assert.match(packageJson.scripts["db:migrate:stories"], /wrangler d1 execute blueski-core --remote --file=worker\/migrations\/20261229_ephemeral_stories\.sql/);
  assert.doesNotMatch(packageJson.scripts.build, /db:migrate:stories/);
});
