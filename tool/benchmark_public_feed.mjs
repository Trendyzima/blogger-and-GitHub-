#!/usr/bin/env node
/**
 * Bounded, read-only public-feed cache benchmark.
 *
 * This deliberately does not load-test authenticated writes, D1 mutations,
 * federation inboxes, or Blogger publishing. Run those only against staging.
 */
const apiBase = process.env.TESTAGRAM_API_BASE;
if (!apiBase) throw new Error("Set TESTAGRAM_API_BASE, for example https://api.flixnet.testagram.site");
if (process.env.TESTAGRAM_BENCHMARK_CONFIRM !== "YES") {
  throw new Error("Set TESTAGRAM_BENCHMARK_CONFIRM=YES to acknowledge the bounded public GET benchmark.");
}

const base = new URL(apiBase);
const allowedHosts = new Set(["api.flixnet.testagram.site", "api.testagram.site", "localhost", "127.0.0.1"]);
if (!allowedHosts.has(base.hostname)) throw new Error("Benchmark host is not allow-listed: " + base.hostname);
if (base.protocol !== "https:" && base.hostname !== "localhost" && base.hostname !== "127.0.0.1") {
  throw new Error("HTTPS is required except for localhost development.");
}

const integer = (name, fallback, min, max) => {
  const value = Number.parseInt(process.env[name] || String(fallback), 10);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(name + " must be an integer between " + min + " and " + max);
  }
  return value;
};
const requests = integer("BENCHMARK_REQUESTS", 60, 1, 500);
const concurrency = integer("BENCHMARK_CONCURRENCY", 10, 1, 20);
const maxResults = integer("BENCHMARK_MAX_RESULTS", 500, 1, 500);
const url = new URL("/api/public/feed", base);
url.searchParams.set("maxResults", String(maxResults));
url.searchParams.set("startIndex", "1");

const percentile = (values, fraction) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
};

async function requestFeed(label) {
  const started = performance.now();
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  const body = await response.text();
  const elapsedMs = performance.now() - started;
  if (!response.ok) throw new Error(label + " returned HTTP " + response.status + ": " + body.slice(0, 180));
  const payload = JSON.parse(body);
  if (!payload || typeof payload.feed !== "object" || payload.feed === null) {
    throw new Error(label + " did not return a Blogger feed object.");
  }
  return {
    elapsedMs,
    bytes: Buffer.byteLength(body),
    entries: Array.isArray(payload.feed.entry) ? payload.feed.entry.length : 0,
    cfCacheStatus: response.headers.get("cf-cache-status") || "unknown",
    appCacheStatus: response.headers.get("x-testagram-cache") || "unknown",
    cacheControl: response.headers.get("cache-control") || "",
  };
}

const warmup = await requestFeed("Warm-up");
const results = [];
let next = 0;
const started = performance.now();
async function worker() {
  while (true) {
    const index = next++;
    if (index >= requests) return;
    results[index] = await requestFeed("Request " + (index + 1));
  }
}
await Promise.all(Array.from({ length: Math.min(concurrency, requests) }, () => worker()));
const durationMs = performance.now() - started;
const latencies = results.map(result => result.elapsedMs);
const cacheCounts = {};
for (const result of results) {
  const status = result.cfCacheStatus.toUpperCase() + " / " + result.appCacheStatus.toUpperCase();
  cacheCounts[status] = (cacheCounts[status] || 0) + 1;
}
const hits = results.filter(result =>
  result.cfCacheStatus.toUpperCase() === "HIT" ||
  ["HIT", "STALE"].includes(result.appCacheStatus.toUpperCase())
).length;
const failures = results.filter(result =>
  result.cfCacheStatus.toUpperCase() === "BYPASS" ||
  result.cfCacheStatus.toUpperCase() === "DYNAMIC"
).length;
const summary = {
  endpoint: url.toString(),
  warmup,
  requests,
  concurrency,
  maxResults,
  durationMs: Math.round(durationMs),
  requestsPerSecond: Number((requests / (durationMs / 1000)).toFixed(2)),
  latencyMs: {
    p50: Math.round(percentile(latencies, 0.50)),
    p95: Math.round(percentile(latencies, 0.95)),
    max: Math.round(Math.max(...latencies)),
  },
  averageResponseBytes: Math.round(results.reduce((sum, item) => sum + item.bytes, 0) / results.length),
  feedEntriesReturned: results[0]?.entries ?? 0,
  cacheHitsObserved: hits,
  cacheHitRatio: Number((hits / requests).toFixed(3)),
  cacheStatusCounts: cacheCounts,
  dynamicOrBypassResponses: failures,
};
console.log(JSON.stringify(summary, null, 2));
if (summary.cacheHitRatio < 0.8) {
  console.warn("WARNING: fewer than 80% of benchmark responses were identified as cache hits; inspect response headers and Cloudflare cache configuration.");
}
