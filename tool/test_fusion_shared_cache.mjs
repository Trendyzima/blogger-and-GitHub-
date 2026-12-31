import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const design = readFileSync(new URL("../docs/capacity/fusion-shared-cache-architecture.md", import.meta.url), "utf8");

test("shared aggregate cache is keyed by a non-sensitive stable fingerprint", () => {
  assert.ok(worker.includes('crypto.subtle.digest("SHA-256"'));
  assert.ok(worker.includes("feed-engagement-v2"));
  assert.ok(worker.includes("JSON.stringify(keys)"));
  assert.ok(worker.includes("cacheKeys=await feedEngagementCacheKeys(requestUrl,keys)"));
  assert.doesNotMatch(worker, /searchParams\.set\(["'](?:token|authorization|userId|accountId)["']/i);
});

test("cache hits avoid D1 version reads and mutation-time version writes", () => {
  const start = worker.indexOf("async function getCachedFeedEngagementCounts");
  const end = worker.indexOf("const te=new TextEncoder()", start);
  const block = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(block, /feed_engagement_versions/);
  assert.match(block, /cache\.match\(cacheKeys\.fresh\)/);
  assert.match(block, /cache\.match\(cacheKeys\.stale\)/);
  assert.match(block, /ctx\.waitUntil\(refreshFeedEngagementCounts/);
  const refreshStart = worker.indexOf("async function refreshFeedEngagementCounts");
  const refreshEnd = worker.indexOf("async function getCachedFeedEngagementCounts", refreshStart);
  const refresh = worker.slice(refreshStart, refreshEnd);
  assert.match(refresh, /max-age=10/);
  assert.match(refresh, /max-age=60/);
  assert.match(block, /Promise<\{data:CachedFeedEngagementCounts/);
  assert.match(block, /feedEngagementRefreshes\.get\(key\)/);
});

test("shared payload contains public aggregates only; personal state is overlaid after lookup", () => {
  assert.match(worker, /views:Record<string,number>/);
  assert.match(worker, /SELECT post_key,SUM\(views\) AS count FROM post_view_daily_counts/);
  assert.match(worker, /const views:Record<string,number>=\{\};for\(const key of keys\)views\[key\]=Number\(cached\.data\.views/);
  const start = worker.indexOf('if(p==="/api/feed/engagement"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/comment-replies"&&r.method==="GET")', start);
  const route = worker.slice(start, end);
  assert.ok(route.indexOf("getCachedFeedEngagementCounts") < route.indexOf("SELECT 'liked' AS kind"));
  assert.match(route, /current\(r,e\)/);
  assert.match(route, /SELECT 'liked' AS kind/);
  assert.match(route, /myVote/);
});

test("mutable public feed membership stays uncached until privacy revocation is proven", () => {
  const start = worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/public/feed"&&r.method==="GET")', start);
  const route = worker.slice(start, end);
  assert.match(route, /Do not cache this response/);
  assert.match(route, /cloudflare-cdn-cache-control":"no-store"/);
  assert.ok(design.includes("private-account transitions, post deletion and moderation"));
});

test("Worker Cache API savings are not misreported as Worker-request bypass", () => {
  assert.ok(design.includes("A Worker Cache API hit still invokes the Worker and consumes a Worker request."));
  assert.ok(design.includes("Do not certify 100,000 genuine DAU"));
  assert.ok(design.includes("metadata-only repository conformance mechanism"));
});
