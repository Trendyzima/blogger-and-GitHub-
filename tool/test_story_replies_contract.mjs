import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read("../worker/migrations/20261229_story_replies.sql");
const schema = read("../worker/schema.sql");
const worker = read("../worker/index.ts");
const client = read("../src/stories.tsx");
const css = read("../src/stories.css");
const pkg = JSON.parse(read("../package.json"));

test("Story replies are ephemeral, bounded text records with cascading ownership", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS story_replies/);
  assert.match(migration, /story_id TEXT NOT NULL REFERENCES stories\(id\) ON DELETE CASCADE/);
  assert.match(migration, /user_id TEXT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(migration, /body TEXT NOT NULL CHECK\(length\(trim\(body\)\) BETWEEN 1 AND 1000\)/);
  assert.match(migration, /idx_story_replies_story_time/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS story_replies/);
  assert.match(schema, /idx_story_replies_user_time/);
});

test("Story reply reads inherit Story visibility, block policy and stable cursor pagination", () => {
  assert.match(worker, /if\(p==="\/api\/stories\/replies"&&r\.method==="GET"\)/);
  assert.match(worker, /s\.expires_at>CURRENT_TIMESTAMP/);
  assert.match(worker, /s\.audience='followers'.{0,180}FROM follows f WHERE f\.follower_id=\? AND f\.followed_id=s\.user_id/s);
  assert.match(worker, /member_profile_controls privacy WHERE privacy\.user_id=s\.user_id AND privacy\.is_private=1/);
  assert.match(worker, /FROM user_blocks b WHERE \(b\.blocker_id=\? AND b\.blocked_id=s\.user_id\) OR \(b\.blocker_id=s\.user_id AND b\.blocked_id=\?\)/);
  assert.match(worker, /sr\.created_at<\? OR \(sr\.created_at=\? AND sr\.id<\?\)/);
  assert.match(worker, /ORDER BY sr\.created_at DESC,sr\.id DESC LIMIT \?/);
  assert.match(worker, /Reply limit must be an integer between 1 and 50/);
  assert.match(worker, /next_cursor:/);
});

test("Story reply writes are authenticated, rate-limited, content-filtered and bounded", () => {
  assert.match(worker, /if\(p==="\/api\/stories\/replies"&&r\.method==="POST"\)/);
  assert.match(worker, /write:story-reply",15,60,me\.id/);
  assert.match(worker, /readBoundedRequestBody\(r,4\*1024\)/);
  assert.match(worker, /replyBody\.length>1000/);
  assert.match(worker, /generalAudienceTextAllowed\(replyBody\)/);
  assert.match(worker, /INSERT INTO story_replies\(id,story_id,user_id,body\) VALUES\(\?,\?,\?,\?\)/);
  assert.match(worker, /notifyUser\(e,story\.user_id,me\.id,"story_reply",storyId\)/);
  assert.match(worker, /kind==="comment"\|\|kind==="story_reply"\|\|kind\.startsWith\("answer"\)/);
  assert.match(read("../src/main.tsx"), /n\.kind==="story_reply"[\s\S]{0,180}navigatePage\("home"\)/);
});

test("Story reply deletion is limited to the author or Story owner while the Story is active", () => {
  assert.match(worker, /replyId=p\.slice\("\/api\/stories\/replies\/"\.length\)/);
  assert.match(worker, /story_replies\.user_id=\? OR EXISTS\(SELECT 1 FROM stories s WHERE s\.id=story_replies\.story_id AND s\.user_id=\?\)/);
  assert.match(worker, /s\.status='active' AND s\.expires_at>CURRENT_TIMESTAMP/);
});

test("Story viewer exposes a usable reply thread with loading, pagination and moderation controls", () => {
  assert.match(client, /aria-label="Story replies"/);
  assert.match(client, /\/api\/stories\/replies\?/);
  assert.match(client, /method: "POST", body: JSON\.stringify\(\{ storyId: active\.id, body \}\)/);
  assert.match(client, /Load more replies/);
  assert.match(client, /Sign in to reply/);
  assert.match(client, /reply\.user_id === accountKey \|\| active\.user_id === accountKey/);
  assert.match(client, /replyGeneration/);
  assert.match(css, /\.blueski-story-reply-list/);
  assert.match(css, /@media\(max-width:600px\)/);
});

test("Story replies migration is explicit and joined to the Stories verification suite", () => {
  assert.match(pkg.scripts["db:migrate:story-replies"], /20261229_story_replies\.sql/);
  assert.match(pkg.scripts["test:stories"], /test_story_replies_contract\.mjs/);
  assert.doesNotMatch(pkg.scripts.build, /db:migrate:story-replies/);
});
