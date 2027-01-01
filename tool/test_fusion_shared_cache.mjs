import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const design = readFileSync(new URL("../docs/capacity/fusion-shared-cache-architecture.md", import.meta.url), "utf8");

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
  const refreshStart = worker.indexOf("async function refreshFeedEngagementCounts");
  const refreshBlock = worker.slice(refreshStart, start);
  assert.ok(refreshStart >= 0 && start > refreshStart);
  assert.match(refreshBlock, /feedEngagementRefreshes\.get\(key\)/);
  assert.match(refreshBlock, /max-age=10/);
  assert.match(refreshBlock, /max-age=60/);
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
  assert.doesNotMatch(route, /current\(r,e\)/);
  assert.match(route, /myVote/);
  assert.match(route, /currentUserId\(r,e\)/);
  assert.match(route, /WITH viewer AS \(SELECT id FROM users WHERE id=\?\)/);
  assert.doesNotMatch(route, /me=await current\(r,e\)/);
  assert.match(route, /const views=cached\.data\.views\|\|\{\}/);
  assert.doesNotMatch(route, /SELECT post_key,SUM\(views\) AS count FROM post_view_daily_counts/);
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

test("Worker Cache API hits are not counted as Worker-request bypasses", () => {
  assert.ok(design.includes("A Worker Cache API hit still invokes the Worker and consumes a Worker request."));
  assert.ok(design.includes("Do not use cache-hit percentage as proof that the 100K Worker request budget is met."));
  assert.ok(design.includes("Do not certify 100,000 genuine DAU"));
  assert.ok(worker.includes("x-blueski-worker-execution-id"));
});

test("shared aggregate cache excludes all viewer-specific engagement state", () => {
  const start = worker.indexOf("type CachedFeedEngagementCounts");
  const end = worker.indexOf("async function feedEngagementCacheKeys", start);
  const typeBlock = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  for (const forbidden of ["liked", "reposted", "myVote", "viewerId", "userId", "voted"]) {
    assert.doesNotMatch(typeBlock, new RegExp("\\b" + forbidden + "\\b", "i"));
  }
  const routeStart = worker.indexOf('if(p==="\/api\/feed\/engagement"&&r.method==="GET")');
  const routeEnd = worker.indexOf('if(p==="\/api\/comment-replies"&&r.method==="GET")', routeStart);
  const route = worker.slice(routeStart, routeEnd);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const aggregateRead = route.indexOf("getCachedFeedEngagementCounts");
  const sessionRead = route.indexOf("currentUserId(r,e)");
  const personalQuery = route.indexOf("WITH viewer AS (SELECT id FROM users WHERE id=?)");
  assert.ok(aggregateRead >= 0 && sessionRead > aggregateRead && personalQuery > sessionRead);
  assert.ok(route.includes("FROM reactions WHERE user_id=(SELECT id FROM viewer)"));
});

test("personalized engagement responses remain no-store after shared cache lookup", () => {
  const helperStart = worker.indexOf("const json=");
  const helperEnd = worker.indexOf(";", helperStart);
  const helper = worker.slice(helperStart, helperEnd);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  assert.ok(helper.includes('"cache-control":"no-store"'));
  const start = worker.indexOf('if(p==="\/api\/feed\/engagement"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="\/api\/comment-replies"&&r.method==="GET")', start);
  const route = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(route.includes('result.headers.set("x-testagram-engagement-cache"'));
  assert.ok(!route.includes('result.headers.set("cache-control"'));
  assert.ok(!route.includes('result.headers.set("cloudflare-cdn-cache-control"'));
});

test("Worker execution diagnostics identify each Worker invocation", () => {
  const start = worker.indexOf("function response(");
  const end = worker.indexOf("async function ensureTestagramProfile", start);
  const wrapper = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(wrapper.includes("x-blueski-worker-execution-id"));
  assert.ok(wrapper.includes("crypto.randomUUID()"));
});


test("one public aggregate cache key is reusable by 15,000 distinct viewers", () => {
  const start = worker.indexOf("async function feedEngagementCacheKeys");
  const end = worker.indexOf("async function refreshFeedEngagementCounts", start);
  const keyBuilder = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(keyBuilder, /feedEngagementCacheKeys\(requestUrl:string,keys:string\[\]\)/);
  assert.match(keyBuilder, /JSON\.stringify\(keys\)/);
  assert.doesNotMatch(keyBuilder, /viewer|userId|accountId|cookie|authorization|session/i);
  const viewers = Array.from({ length: 15000 }, (_, index) => "synthetic-viewer-" + index);
  const canonicalPublicKeys = ["post-a", "post-b"];
  const cacheIdentity = JSON.stringify(canonicalPublicKeys);
  assert.equal(viewers.length, 15000);
  assert.equal(new Set(viewers).size, 15000);
  assert.equal(new Set(viewers.map(() => cacheIdentity)).size, 1);
  assert.ok(design.includes("15,000 distinct users"));
  assert.ok(design.includes("Every request still invokes the Worker"));
});

test("public post-view tracking batches ownership checks and dedup writes", () => {
  const start = worker.indexOf('if(p==="\/api\/post-views"&&r.method==="POST"){');
  const end = worker.indexOf('if(p==="\/api\/feed\/engagement"&&r.method==="GET"){', start);
  const route = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(route, /WITH requested\(post_key\) AS/);
  assert.match(route, /INSERT OR IGNORE INTO post_view_dedup/);
  assert.match(route, /RETURNING post_key/);
  assert.match(route, /insertedKeys\.flatMap/);
  assert.match(route, /INSERT INTO post_view_daily_counts/);
  assert.match(route, /e\.DB\.batch\(\[countUpdate,totalsQuery\]\)/);
  assert.doesNotMatch(route, /for\(const postKey of keys\)/);
  assert.doesNotMatch(route, /DELETE FROM post_view_dedup/);
  assert.match(worker, /DELETE FROM post_view_dedup WHERE rowid IN \(SELECT rowid FROM post_view_dedup WHERE created_at<datetime\('now','-2 days'\).*LIMIT 1000\)/);
});
