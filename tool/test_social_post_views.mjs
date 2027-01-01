import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const frontend = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261219_social_post_views.sql", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const deploy = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");

assert.match(migration, /post_view_daily_counts[\s\S]*PRIMARY KEY \(post_key, view_day\)/);
assert.match(migration, /post_view_dedup[\s\S]*PRIMARY KEY \(post_key, viewer_hash, view_day\)/);
assert.match(worker, /if\(p===\"\/api\/post-views\"&&r\.method===\"POST\"\)/);
assert.match(worker, /WHERE owner_id<>\?/);
assert.match(worker, /INSERT OR IGNORE INTO post_view_dedup[\\s\\S]*RETURNING post_key/);
assert.match(worker, /e\\.DB\\.batch\\(\\[countUpdate,totalsQuery\\]\\)/);
assert.match(worker, /post-view\|\"\+day[\s\S]*APP_CRYPTO_SECRET/);
assert.ok(worker.includes("DELETE FROM post_view_dedup WHERE rowid IN (SELECT rowid FROM post_view_dedup WHERE created_at<datetime('now','-2 days') ORDER BY created_at ASC LIMIT 1000)"));
assert.match(worker, /post_view_daily_counts[\s\S]*AS views/);
assert.match(worker, /measuredMetrics:\[.*qualified views/);
assert.match(frontend, /intersectionRatio>=0\.25/);
assert.match(frontend, /setTimeout\(\(\)=>\{timers\.delete\(entry\.target\);if\(active\.has\(entry\.target\)[\s\S]*queueView/);
assert.match(frontend, /pending\.size>=20/);
assert.match(frontend, /batch\.map\(\(\[url\]\)=>url\)/);
assert.match(frontend, /setTimeout\(\(\)=>void flushViews\(\),250\)/);
assert.match(frontend, /\/api\/post-views/);
assert.match(frontend, /post-action-views/);
assert.match(frontend, /creatorAnalytics\.totals\?\.views/);
assert.match(styles, /\.post-action-views/);
console.log("Qualified social post views: API, privacy, deduplication, frontend visibility and UI contracts passed.");
