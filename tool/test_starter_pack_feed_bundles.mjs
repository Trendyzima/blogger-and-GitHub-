import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schemaText = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261214_starter_pack_custom_feeds.sql", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/curation.tsx", import.meta.url), "utf8");
const release = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");

assert.match(schemaText, /CREATE TABLE IF NOT EXISTS starter_pack_feeds/);
assert.match(migration, /REFERENCES starter_packs\(id\) ON DELETE CASCADE/);
assert.match(migration, /REFERENCES custom_feeds\(id\) ON DELETE CASCADE/);
assert.match(migration, /CHECK\(position BETWEEN 0 AND 2\)/);
assert.match(worker, /rawFeedIds\.length>3/);
assert.match(worker, /visibility='public' OR \(owner_id=\? AND \?='private'\)/);
assert.match(worker, /followedFeeds:newFeedIds\.length/);
assert.match(worker, /custom_feed_follows\(feed_id,user_id\)/);
assert.match(worker, /b\.blocked_id=custom_feeds\.owner_id/, "Feed curation must respect blocked account relationships");
assert.match(worker, /b\.blocked_id=f\.owner_id/, "Following a starter pack must not subscribe to feeds from blocked accounts");
assert.match(ui, /Recommend up to 3 custom feeds/);
assert.match(ui, /feedIds:selectedFeedIds/);
assert.match(ui, /Follow people \+ feeds/);
assert.match(release, /- name: Apply starter-pack feed bundle schema/);
assert.match(release, /worker\/migrations\/20261214_starter_pack_custom_feeds\.sql/);
assert.match(release, /- name: Verify starter-pack feed bundle schema\s+run: npx wrangler d1 execute flixnet-social --remote --command="SELECT pack_id,feed_id,position FROM starter_pack_feeds LIMIT 0"/);
assert.match(release, /starter_pack_feeds/);
console.log("PASS: starter pack feed bundle persistence, visibility, limits, subscription and UI contracts");
