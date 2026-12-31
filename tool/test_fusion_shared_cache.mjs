import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");

test("public engagement cache uses a stable SHA-256 fingerprint without raw identity", () => {
  const start = worker.indexOf("async function feedEngagementCacheKeys");
  const end = worker.indexOf("async function refreshFeedEngagementCounts", start);
  const block = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(block, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(block, /feed-engagement-v2/);
  assert.match(block, /JSON\.stringify\(keys\)/);
  assert.doesNotMatch(block, /searchParams\.set\(["'](?:token|authorization|userId|accountId|cookie)["']/i);
});

test("aggregate cache hits avoid D1 version reads and mutation-time version writes", () => {
  const start = worker.indexOf("async function getCachedFeedEngagementCounts");
  const end = worker.indexOf("const te=new TextEncoder()", start);
  const block = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(block, /feed_engagement_versions/);
  assert.match(block, /cache\.match\(cacheKeys\.fresh\)/);
  assert.match(block, /cache\.match\(cacheKeys\.stale\)/);
  assert.match(block, /ctx\.waitUntil\(refreshFeedEngagementCounts/);
  assert.match(block, /feedEngagementRefreshes\.get\(key\)/);
  assert.match(block, /max-age=10/);
  assert.match(block, /max-age=60/);
  assert.match(block, /deliberately eventual-consistent/);
  assert.doesNotMatch(worker, /INSERT INTO feed_engagement_versions/);
});

test("shared aggregate payload is public-only and viewer state is overlaid separately", () => {
  assert.match(worker, /views:Record<string,number>/);
  assert.match(worker, /SELECT post_key,SUM\(views\) AS count FROM post_view_daily_counts/);
  const start = worker.indexOf('if(p==="\/api\/feed\/engagement"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="\/api\/comment-replies"&&r.method==="GET")', start);
  const route = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(route.indexOf("getCachedFeedEngagementCounts") < route.indexOf("SELECT 'liked' AS kind"));
  assert.match(route, /current\(r,e\)/);
  assert.match(route, /myVote/);
});

test("unified public posts reuse only the current generation and remain externally no-store", () => {
  const start = worker.indexOf('if(p==="\/api\/public\/posts"&&r.method==="GET"){');
  const end = worker.indexOf('if(p==="\/api\/public\/feed"&&r.method==="GET"){', start);
  const route = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  const generationRead = route.indexOf("SELECT revision FROM blogger_public_feed_revision WHERE id=1");
  const cacheLookup = route.indexOf("caches.default.match(generationCacheKey)");
  assert.ok(generationRead >= 0 && cacheLookup > generationRead);
  assert.match(route, /__testagram_cache\/public-posts\/generation-v1/);
  assert.match(route, /cacheUrl\.searchParams\.set\("generation",String\(generation\)\)/);
  assert.match(route, /cacheUrl\.searchParams\.set\("maxResults",String\(maxResults\)\)/);
  assert.match(route, /cacheUrl\.searchParams\.set\("startIndex",String\(startIndex\)\)/);
  assert.match(route, /cacheUrl\.searchParams\.set\("youtube"/);
  assert.match(route, /cache-control":"public, max-age=60/);
  assert.match(route, /cache-control":"no-store/);
  assert.match(route, /cloudflare-cdn-cache-control":"no-store/);
  assert.match(route, /GENERATION_HIT/);
  assert.doesNotMatch(route, /getPublicFeedSnapshot|VPS_PUBLIC_SNAPSHOT/);
});

test("generation cache key contains no account, session or credential material", () => {
  const start = worker.indexOf('const cacheUrl=new URL("/__testagram_cache/public-posts/generation-v1"');
  const end = worker.indexOf("generationCacheKey=new Request", start);
  const key = worker.slice(start, end).toLowerCase();
  assert.ok(start >= 0 && end > start);
  for (const forbidden of ["cookie", "authorization", "bearer", "session", "user_id", "owner_id", "token"]) {
    assert.ok(!key.includes(forbidden), "forbidden cache-key material: " + forbidden);
  }
});
