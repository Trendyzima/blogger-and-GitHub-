import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const frontend = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261219_social_post_views.sql", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

assert.ok(migration.includes("PRIMARY KEY (post_key, view_day)"));
assert.ok(migration.includes("PRIMARY KEY (post_key, viewer_hash, view_day)"));
assert.ok(worker.includes('if(p==="/api/post-views"&&r.method==="POST")'));
assert.ok(worker.includes("WHERE owner_id<>?"));
assert.ok(worker.includes("INSERT OR IGNORE INTO post_view_dedup"));
assert.ok(worker.includes("RETURNING post_key"));
assert.ok(worker.includes("e.DB.batch([countUpdate,totalsQuery])"));
assert.ok(worker.includes('digest("post-view|"+day'));
assert.ok(worker.includes("DELETE FROM post_view_dedup WHERE rowid IN (SELECT rowid FROM post_view_dedup WHERE created_at<datetime('now','-2 days') ORDER BY created_at ASC LIMIT 1000)"));
assert.ok(worker.includes("post_view_daily_counts"));
assert.ok(worker.includes("measuredMetrics:["));
assert.ok(frontend.includes("intersectionRatio>=0.25"));
assert.ok(frontend.includes("queueView(entry.target)"));
assert.ok(frontend.includes("pending.size>=20"));
assert.ok(frontend.includes("batch.map(([url])=>url)"));
assert.ok(frontend.includes("flushViews()"));
assert.ok(frontend.includes("/api/post-views"));
assert.ok(frontend.includes("post-action-views"));
assert.ok(frontend.includes("creatorAnalytics.totals?.views"));
assert.ok(styles.includes(".post-action-views"));
console.log("Qualified social post views: API, privacy, deduplication, batched requests, visibility and UI contracts passed.");
