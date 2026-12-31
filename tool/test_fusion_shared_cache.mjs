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

test("mutable public post bodies remain no-store and never fall back to stale VPS snapshots", () => {
  const start = worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/public/feed"&&r.method==="GET")', start);
  const route = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(route, /"cache-control":"no-store"/);
  assert.match(route, /"cloudflare-cdn-cache-control":"no-store"/);
  assert.match(route, /x-testagram-cache-policy":"NO_SHARED_CACHE"/);
  assert.doesNotMatch(route, /putPublicFeedSnapshot|getPublicFeedSnapshot|VPS_PUBLIC_SNAPSHOT|cache-tag/);
  assert.match(worker, /invalidateBloggerPublicPostsCache\(r,ctx\)/);
  assert.ok(design.includes("Worker Cache API deletion is local to the executing cache location"));
  assert.ok(design.includes("mutable unified posts remain no-store"));
});

test("Worker Cache and Cache API quota accounting are not conflated", () => {
  assert.ok(design.includes("A Worker Cache API hit still invokes the Worker and consumes a Worker request."));
  assert.ok(design.includes("Worker Cache API hits reduce D1 work but still invoke the Worker and count as Worker requests."));
  assert.ok(design.includes("Do not certify 100,000 genuine DAU"));
  assert.ok(design.includes("metadata-only repository conformance mechanism"));
});

test("shared aggregate cache payload excludes all viewer-specific engagement state", () => {
  const start = worker.indexOf("type CachedFeedEngagementCounts");
  const end = worker.indexOf("async function feedEngagementCacheKeys", start);
  const typeBlock = worker.slice(start, end);
  assert.ok(start >= 0 && end > start, "aggregate cache type must be discoverable");
  for (const forbidden of ["liked", "reposted", "myVote", "viewerId", "userId", "voted"]) {
    assert.doesNotMatch(typeBlock, new RegExp("\\b" + forbidden + "\\b", "i"));
  }
  const routeStart = worker.indexOf('if(p==="/api/feed/engagement"&&r.method==="GET")');
  const routeEnd = worker.indexOf('if(p==="/api/comment-replies"&&r.method==="GET")', routeStart);
  const route = worker.slice(routeStart, routeEnd);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const aggregateRead = route.indexOf("getCachedFeedEngagementCounts");
  const sessionRead = route.indexOf("current(r,e)");
  const personalQuery = route.indexOf("FROM reactions WHERE user_id=?");
  assert.ok(aggregateRead >= 0 && sessionRead > aggregateRead && personalQuery > sessionRead,
    "shared aggregates must be loaded independently before authenticated viewer overlay");
  assert.match(route, /liked:liked\.has\(key\)/);
  assert.match(route, /reposted:reposted\.has\(key\)/);
  assert.match(route, /myVote/);
  assert.doesNotMatch(route, /cloudflare-cdn-cache-control["']\s*:\s*["']public/);
});

test("personalized engagement response inherits no-store even when shared aggregates hit", () => {
  const helper = worker.match(/const json=\(x:unknown,status=200\)=>new Response\(JSON\.stringify\(x\),\{status,headers:\{([^}]+)\}\}\)/);
  assert.ok(helper, "response helper must be present");
  assert.match(helper[1], /cache-control["']\s*:\s*["']no-store/);
  const routeStart = worker.indexOf('if(p==="/api/feed/engagement"&&r.method==="GET")');
  const routeEnd = worker.indexOf('if(p==="/api/comment-replies"&&r.method==="GET")', routeStart);
  const route = worker.slice(routeStart, routeEnd);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  assert.match(route, /const result=json\(/);
  assert.match(route, /result\.headers\.set\("x-testagram-engagement-cache"/);
  assert.doesNotMatch(route, /result\.headers\.set\(["'](?:cache-control|cloudflare-cdn-cache-control)["']\s*,\s*["']public/);
});

test("Worker execution diagnostics distinguish Worker Cache API hits from upstream edge reuse", () => {
  const start = worker.indexOf("function response(");
  const end = worker.indexOf("async function ensureTestagramProfile", start);
  const wrapper = worker.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(wrapper, /x-blueski-worker-execution-id/);
  assert.match(wrapper, /crypto\.randomUUID\(\)/);
});
