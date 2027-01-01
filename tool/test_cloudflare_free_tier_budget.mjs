import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDailyMaintenanceWindow } from "../worker/schedule-budget.ts";

const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const mediaPolicy = readFileSync(new URL("../docs/architecture/unified-media-upload-pipeline.md", import.meta.url), "utf8");
const resourceBudget = readFileSync(new URL("../docs/architecture/cloudflare-resource-budget.md", import.meta.url), "utf8");
const retentionMigration = readFileSync(new URL("../worker/migrations/20261226_bounded_metadata_retention.sql", import.meta.url), "utf8");
const deployWorkflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const cloudflareSetup = readFileSync(new URL("../CLOUDFLARE_SETUP.md", import.meta.url), "utf8");
const federationRuntime = readFileSync(new URL("../docs/fediverse-hybrid-runtime.md", import.meta.url), "utf8");
const stagingConfig = readFileSync(new URL("../wrangler.blueski.toml", import.meta.url), "utf8");
const sharedCacheContract = readFileSync(new URL("../docs/FUSION_SHARED_CACHE_CAPACITY.md", import.meta.url), "utf8");
const feedGenerationMigration = readFileSync(new URL("../worker/migrations/20261231_public_feed_generation.sql", import.meta.url), "utf8");

test("daily retention sweep runs at midnight UTC", () => {
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 0, 0)), true);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 0, 5)), false);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 12, 0)), false);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 23, 55)), false);
});

test("invalid scheduled timestamps never trigger destructive maintenance", () => {
  assert.equal(isDailyMaintenanceWindow(0), false);
  assert.equal(isDailyMaintenanceWindow(-1), false);
  assert.equal(isDailyMaintenanceWindow(Number.NaN), false);
  assert.equal(isDailyMaintenanceWindow(Number.POSITIVE_INFINITY), false);
});

test("Worker and active-client polling stay on the low-traffic cadence", () => {
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.ok(wrangler.includes('crons = ["*/5 * * * *"]'));
  const videoRouteStart = worker.indexOf('if(p==="/api/public/videos"');
  const videoRouteEnd = worker.indexOf('if(p==="/api/public/topics"', videoRouteStart);
  const videoRoute = worker.slice(videoRouteStart, videoRouteEnd);
  assert.ok(videoRoute.includes('"cache-control":"no-store"') && videoRoute.includes('"cloudflare-cdn-cache-control":"no-store"'), "mutable Reels inventory must bypass edge caching so background video indexing is visible promptly");
  assert.ok(worker.includes("blogger_post_owners.blogger_post_id IS NOT excluded.blogger_post_id OR blogger_post_owners.title IS NOT excluded.title"));
  const topicStart = worker.indexOf('if(p==="/api/public/topics"&&r.method==="GET")');
  const topicEnd = worker.indexOf('if(p==="/api/public/blogger-video"', topicStart);
  const topicRoute = worker.slice(topicStart, topicEnd);
  assert.ok(topicRoute.includes('"cache-control":"public, max-age=300"') && topicRoute.includes("noStorePublicResponse(cacheable)"),
    "topic aggregates may use generation-keyed local reuse, but the externally mutable response stays no-store");
  assert.ok(app.includes("window.addEventListener(\"focus\",reconcile)")&&app.includes("document.addEventListener(\"visibilitychange\",reconcile)")&&!app.includes("window.setInterval(()=>void reconcile(),30000)"),"Blogger draft reconciliation must be focus/visibility driven rather than periodic Worker polling.");
  assert.ok(app.includes("Math.floor(Date.now()/600000)"));
  assert.ok(app.includes("document.addEventListener(\"visibilitychange\",syncVisibleMixWindow)")&&app.includes("window.addEventListener(\"focus\",syncVisibleMixWindow)")&&!app.includes("setInterval(syncVisibleMixWindow"),"feed remix windows must update on foreground activity without periodic polling.");
  assert.ok(app.includes("Date.now()-lastRefresh<590000"));
  assert.ok(app.includes("Date.now()-lastRefresh<590000")&&app.includes("window.addEventListener(\"focus\",onVisible)")&&!app.includes("setInterval(()=>void refreshVideoInventory"),"video inventory refresh must be foreground-only and rate-limited to ten-minute intervals.");
  assert.ok(app.includes("window.addEventListener(\"focus\",onVisible)")&&!app.includes("setInterval(()=>void refreshNotifications"),"notification refresh must be driven by foreground activity rather than a background timer.");
  assert.ok(app.includes("},30000);return()=>window.clearTimeout(timer)},[accountUser?.id,accountUser?.location,feedLearningReadyUser,notInterestedIds,preferredMedia,feedExposureVersion])"));
  assert.ok(!app.includes("window.setInterval(()=>void reconcile(),10000)"));
});


test("Fusion shared-edge cache covers safe public reads and keeps private unified feeds uncached", () => {
  const publicPostsStart = worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET")');
  const publicPostsEnd = worker.indexOf('if(p==="/api/public/feed"&&r.method==="GET")', publicPostsStart);
  const publicPostsRoute = worker.slice(publicPostsStart, publicPostsEnd);
  assert.ok(publicPostsRoute.includes('cacheUrl.searchParams.set("generation",String(generation))'), "unified feed Worker cache keys must include the durable D1 generation");
  assert.ok(publicPostsRoute.includes("caches.default.match(generationCacheKey)"), "same-generation public feed representations should be reused inside a POP");
  assert.ok(publicPostsRoute.includes("SELECT revision FROM blogger_public_feed_revision WHERE id=1") && publicPostsRoute.includes("public, max-age=60"), "generation reuse must validate one indexed D1 revision and keep its Worker cache TTL bounded to 60 seconds");
  assert.ok(publicPostsRoute.includes('"x-testagram-cache":"GENERATION_HIT"'), "generation-cache hits must be observable separately from CDN edge hits");
  assert.ok(publicPostsRoute.indexOf("schedulePublicPostsBackfill(r,e,ctx)") > publicPostsRoute.indexOf("if(cached)return new Response"), "cache hits must skip Blogger backfill scheduling and its extra work");
  assert.ok(publicPostsRoute.includes('"cloudflare-cdn-cache-control":"no-store"'), "generation-keyed Worker reuse must not silently become a stale shared CDN cache");
  const publicReadRoutes = ["/api/public/blogger-feed-revision", "/api/public/videos", "/api/public/topics", "/api/public/blogger-video", "/api/public/posts", "/api/public/feed", "/api/capabilities"];
  const responseWrapperStart = worker.indexOf("function response(r:Response");
  const responseWrapperEnd = worker.indexOf("async function ensureTestagramProfile", responseWrapperStart);
  const responseWrapper = worker.slice(responseWrapperStart, responseWrapperEnd);
  assert.ok(responseWrapper.includes('if(!headers.has("cache-control"))headers.set("cache-control","no-store")') && responseWrapper.includes('if(!headers.has("cloudflare-cdn-cache-control"))headers.set("cloudflare-cdn-cache-control","no-store")'), "all API responses receive an explicit default browser and shared-edge policy");
  assert.ok(responseWrapper.includes('headers.set("x-blueski-worker-execution-id",crypto.randomUUID())'), "each Worker execution must expose a fresh diagnostic ID so upstream edge reuse can be distinguished from Worker Cache API hits");
  const getRouteCount = [...worker.matchAll(/if\(p===["\'][^"\']+["\']\s*&&\s*r\.method===["\']GET["\']/g)].length;
  assert.ok(getRouteCount >= 90, "route policy coverage inventory must include the full GET surface, not only /api/public routes");
  assert.ok(worker.includes('if((p==="/api/legal-documents/privacy"') && worker.includes('"cloudflare-cdn-cache-control":"public, max-age=300, stale-while-revalidate=3600"'), "published legal documents use an explicit shared-edge policy");
  for (const path of publicReadRoutes) {
    const start = worker.indexOf('if(p==="' + path + '"');
    assert.ok(start >= 0, "public route is registered: " + path);
    const nextRoute = worker.indexOf("if(p===", start + 1);
    const route = worker.slice(start, nextRoute > start ? nextRoute : worker.length);
    assert.ok((route.includes("cache-control") && route.includes("cloudflare-cdn-cache-control")) || route.includes("noStorePublicResponse("), "every public read route must declare both browser and shared-edge policy, directly or through the no-store helper: " + path);
  }
  for (const path of ["/api/public/videos", "/api/public/blogger-video", "/api/public/posts"]) {
    const start = worker.indexOf('if(p==="' + path + '"');
    const nextRoute = worker.indexOf("if(p===", start + 1);
    const route = worker.slice(start, nextRoute > start ? nextRoute : worker.length);
    assert.ok(route.includes('"cache-control":"no-store"') && route.includes('"cloudflare-cdn-cache-control":"no-store"'), "sensitive or highly mutable public data must be explicitly uncached: " + path);
  }
  const revisionStart = worker.indexOf('if(p==="/api/public/blogger-feed-revision"');
  const revisionEnd = worker.indexOf('if(p==="/api/blogger/websub"', revisionStart);
  const revisionRoute = worker.slice(revisionStart, revisionEnd);
  assert.ok(revisionRoute.includes('"cache-control":"public, max-age=15, s-maxage=30, stale-while-revalidate=30"'));
  assert.ok(revisionRoute.includes('"cloudflare-cdn-cache-control":"public, max-age=30, stale-while-revalidate=30"'));
  assert.ok(revisionRoute.includes('etag'));
  assert.ok(revisionRoute.includes('if-none-match') && revisionRoute.includes('status:304'), "public revision supports conditional requests without returning a body");
  assert.ok(revisionRoute.includes('cache.put(cacheKey,result.clone())'), "the shared revision representation is stored independently of conditional responses");
  assert.ok(publicPostsRoute.includes('"cache-control":"no-store"') && publicPostsRoute.includes('"cloudflare-cdn-cache-control":"no-store"'));
  assert.ok(sharedCacheContract.includes("100% of eligible public, non-personalized GET/HEAD routes"));
  assert.ok(sharedCacheContract.includes("Worker Cache API hits alone do not bypass Worker invocation"));
  assert.ok(sharedCacheContract.includes("CF-Cache-Status") && sharedCacheContract.includes("HIT / (HIT + MISS + EXPIRED + REVALIDATED)"), "95% and 99% targets must be measured at the shared edge, not inferred from Worker cache hits");
  assert.ok(sharedCacheContract.includes("Unified public posts"));
  assert.ok(sharedCacheContract.includes("Privacy, delete, disconnect, moderation and ownership revocation tests"));
  assert.ok(sharedCacheContract.includes("Secret-minimized invalidation and trust"), "cache invalidation must use the secret-minimized Fusion trust model");
  for (const forbidden of ["CACHE_PURGE_TOKEN", "CACHE_HMAC_KEY", "SHARED_CACHE_SECRET", "CLOUDFLARE_API_TOKEN"]) {
    assert.ok(!worker.includes(forbidden), "shared caching must not add a long-lived cache credential: " + forbidden);
    assert.ok(!sharedCacheContract.includes(forbidden), "the cache contract must not require a static cache credential: " + forbidden);
  }
  assert.ok(sharedCacheContract.includes("short-lived workload identity"), "future global invalidation must use workload identity rather than a permanent shared secret");
  assert.ok(sharedCacheContract.includes("Worker Cache API deletion is local"), "local cache deletion must never be misreported as global CDN invalidation");
  assert.ok(feedGenerationMigration.includes("CREATE TABLE IF NOT EXISTS blogger_public_feed_revision"));
  for (const trigger of ["trg_public_feed_gen_blog_connect", "trg_public_feed_gen_blog_update", "trg_public_feed_gen_blog_disconnect", "trg_public_feed_gen_privacy_insert", "trg_public_feed_gen_privacy_update", "trg_public_feed_gen_privacy_delete", "trg_public_feed_gen_native_insert", "trg_public_feed_gen_native_update", "trg_public_feed_gen_native_delete", "trg_public_feed_gen_youtube_visibility_update", "trg_public_feed_gen_profile_insert", "trg_public_feed_gen_profile_delete", "trg_public_feed_gen_social_profile_insert", "trg_public_feed_gen_social_profile_delete"]) assert.ok(feedGenerationMigration.includes(trigger), "missing durable feed generation trigger: " + trigger);
  assert.ok(packageJson.scripts["test:public-feed-generation"].includes("tests.test_public_feed_generation_migration"));
  assert.ok(worker.includes("async function bumpPublicFeedGeneration"), "content mutations need an explicit batched generation update");
  assert.ok(worker.includes("batchResults.slice(owners.length,owners.length+1).some(result=>Number(result.meta?.changes||0)>0)"), "unchanged Blogger polls must not advance the feed generation or churn cache keys");
  assert.ok(feedGenerationMigration.includes("trg_public_feed_gen_native_insert") && feedGenerationMigration.includes("trg_public_feed_gen_youtube_visibility_update"), "native and YouTube visibility mutations must advance generation transactionally");
  assert.ok(worker.includes("UPDATE youtube_public_videos SET excluded_at=CURRENT_TIMESTAMP"), "YouTube exclusion must use the guarded source-row mutation covered by the generation trigger");
  assert.ok(!worker.includes("Native post generation update deferred"), "native generation must not be best-effort after a successful publish");
  assert.ok(deployWorkflow.includes("apply_public_feed_generation_migration") && deployWorkflow.includes("20261231_public_feed_generation.sql"), "production must have an isolated, explicit generation migration gate");
  assert.ok(deployWorkflow.includes("generation_check") && deployWorkflow.includes("trg_public_feed_gen_%"), "Worker deployment must fail closed unless the durable generation row and triggers are installed");
  assert.ok(!feedGenerationMigration.includes("trg_public_feed_gen_blogger_insert"), "bulk Blogger ingestion must not pay one extra D1 write per post");
});

test("public media binaries stay in member-owned Blogger and production adds no Cloudflare blob store", () => {
  assert.match(wrangler, /database_name = "blueski-core"/);
  assert.match(wrangler, /database_name = "blueski-preview"/);
  assert.equal((wrangler.match(/database_name =/g) || []).length, 2, "only isolated production and preview D1 databases are configured");
  assert.doesNotMatch(wrangler, /^\[\[(?:r2_buckets|kv_namespaces|durable_objects\.bindings|queues\.producers|workflows)\]\]/m);
  assert.doesNotMatch(stagingConfig, /^\[\[(?:d1_databases|r2_buckets|kv_namespaces|durable_objects\.bindings|queues\.producers|workflows)\]\]/m);
  assert.ok(cloudflareSetup.includes("Do not restore `testagram.site`, `flixnet-social`"));
  assert.ok(cloudflareSetup.includes("each member publishes through their own connected Blogger blog"));
  assert.ok(cloudflareSetup.includes("blueski-core"));
  const start = schema.indexOf("CREATE TABLE IF NOT EXISTS media_assets(");
  const end = schema.indexOf("\n);", start);
  assert.ok(start >= 0 && end > start, "media_assets schema must exist");
  const mediaAssets = schema.slice(start, end);
  assert.match(mediaAssets, /storage_provider TEXT NOT NULL DEFAULT 'blogger' CHECK\(storage_provider='blogger'\)/);
  assert.doesNotMatch(mediaAssets, /\bBLOB\b/i);
  assert.ok(mediaPolicy.includes("Blogger is the canonical binary host"));
  assert.ok(mediaPolicy.includes("D1 stores owner, blog, provider post, asset URL, MIME, size, fingerprint and lifecycle metadata only"));
  assert.ok(resourceBudget.includes("5 million rows read/day"));
  assert.ok(resourceBudget.includes("100,000 rows written/day"));
  assert.ok(resourceBudget.includes("10,000 operations/day"));
  assert.ok(resourceBudget.includes("24-hour message retention"));
  assert.ok(resourceBudget.includes("at most 12 due blogs per five-minute scheduled run"));
  assert.ok(resourceBudget.includes("at most two accounts per run"));
  assert.ok(resourceBudget.includes("at most two jobs per scheduled batch"));
  assert.ok(resourceBudget.includes("at most 60 due deliveries per run"));
  assert.ok(worker.includes("binaryUploaded:false"));
  assert.ok(worker.includes("awaiting_blogger_editor_upload"));
});

test("Fediverse core is provider-neutral and Cloudflare services remain optional support", () => {
  assert.ok(federationRuntime.includes("Cloudflare is supporting, not the federation core"));
  assert.ok(federationRuntime.includes("The current Main production deployment still executes on Cloudflare Workers"));
  assert.ok(federationRuntime.includes("The target is not achieved until the federation API is moved to an independently hosted origin"));
  assert.ok(federationRuntime.includes("Do not use GitHub Actions as the replacement live server"));
  assert.ok(federationRuntime.includes("Queue outage or quota exhaustion falls back to the durable core outbox"));
  assert.doesNotMatch(wrangler, /^\[\[queues\.(?:producers|consumers)\]\]/m);
});

test("metadata retention is bounded without deleting verified Blogger assets", () => {
  assert.ok(worker.includes("DELETE FROM media_upload_jobs WHERE id IN (SELECT id FROM media_upload_jobs WHERE status='failed' AND provider_post_id IS NULL AND provider_message_id IS NULL AND media_asset_id IS NULL AND updated_at<datetime('now','-90 days') ORDER BY updated_at ASC LIMIT 250)"));
  assert.ok(worker.includes("DELETE FROM federated_media_import_jobs WHERE id IN (SELECT id FROM federated_media_import_jobs WHERE status IN ('permanent_failure','blocked') AND provider_upload_job_id IS NULL AND provider_asset_id IS NULL AND provider_media_url IS NULL AND updated_at<datetime('now','-90 days') ORDER BY updated_at ASC LIMIT 250)"));
  assert.ok(worker.includes("DELETE FROM blogger_media_sources WHERE id IN (SELECT id FROM blogger_media_sources WHERE source_status='removed' AND updated_at<datetime('now','-180 days') ORDER BY updated_at ASC LIMIT 250)"));
  assert.match(worker, /expires_at<=CURRENT_TIMESTAMP/);
  assert.match(retentionMigration, /idx_media_upload_jobs_failed_retention/);
  assert.match(retentionMigration, /idx_federated_media_import_terminal_retention/);
  assert.match(retentionMigration, /idx_blogger_media_sources_removed_retention/);
  assert.doesNotMatch(retentionMigration, /DELETE FROM media_assets/i);
  assert.ok(deployWorkflow.includes("worker/migrations/20261226_bounded_metadata_retention.sql"));
  assert.ok(deployWorkflow.includes("inputs.apply_bounded_metadata_retention && !inputs.audit_only"));
  const retentionStep = deployWorkflow.split("- name: Apply bounded metadata retention indexes", 2)[1]?.split("\n      - name:", 1)[0] || "";
  const unrelatedMigrationStep = deployWorkflow.split("- name: Upgrade D1 for recursive social comment replies", 2)[1]?.split("\n      - name:", 1)[0] || "";
  assert.ok(retentionStep.includes("inputs.apply_bounded_metadata_retention && !inputs.audit_only"));
  assert.ok(unrelatedMigrationStep.includes("inputs.apply_d1_migrations && !inputs.audit_only"));
  assert.ok(packageJson.scripts["db:init"].includes("20261226_bounded_metadata_retention.sql"));
});

test("capacity governor keeps hard-limit handling resource-scoped and protects free-tier headroom", () => {
  assert.ok(resourceBudget.includes("## 10. Capacity governor and exhaustion prevention"));
  assert.ok(resourceBudget.includes("At/above 70%"));
  assert.ok(resourceBudget.includes("At/above 90%"));
  assert.ok(resourceBudget.includes("Snapshot reads are deliberately **opt-in and disabled by default**"));
  assert.ok(resourceBudget.includes("five-minute maximum TTL"));
  assert.ok(resourceBudget.includes("signed live write/read") || resourceBudget.includes("live signed write/read"));
  assert.doesNotMatch(resourceBudget, /does not yet serve a VPS snapshot/);
  assert.ok(resourceBudget.includes("only the allowlisted"));
  assert.ok(resourceBudget.includes("never evict pending accepted commands"));
  assert.ok(resourceBudget.includes("authoritative live account-wide quota counters"));
  assert.ok(worker.includes('reportD1QuotaFailure(e,"d1.rows_read")'));
  assert.ok(worker.includes('reportD1QuotaFailure(e,"d1.rows_written")'));
});

test("capacity exhaustion discards only disposable snapshots and preserves creator-owned Blogger data", () => {
  assert.ok(resourceBudget.includes("### Full-capacity disposal and Blogger offload rules"));
  assert.ok(resourceBudget.includes("separate bounded store/file from the D1 reaction journal"));
  assert.ok(resourceBudget.includes("evict only expired or least-recently-used snapshots"));
  assert.ok(resourceBudget.includes("never delete an unacknowledged item"));
  assert.ok(resourceBudget.includes("Never use the platform's central Blogger blog"));
  assert.ok(resourceBudget.includes("Do not inject VPS feed snapshots, quota counters, journal files"));
});