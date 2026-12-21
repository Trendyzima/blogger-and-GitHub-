import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const vpsClient = readFileSync(new URL("../worker/video-ingest-vps.ts", import.meta.url), "utf8");

test("Worker deployment preserves existing Cloudflare secrets by default", () => {
  assert.match(workflow, /sync_worker_secrets:[\s\S]*?default:\s*false/);
  assert.match(workflow, /Validate and stage approved Worker secrets[\s\S]*?if:\s*\$\{\{\s*!inputs\.audit_only\s*&&\s*inputs\.sync_worker_secrets\s*\}\}/);
  assert.match(workflow, /if \[\[ "\$\{\{ inputs\.sync_worker_secrets \}\}" == "true" \]\]; then[\s\S]*?wrangler deploy --secrets-file[\s\S]*?else[\s\S]*?wrangler deploy "\$\{BLOGGER_BLOG_ID_ARGS\[@\]\}"/);
  assert.match(workflow, /Code-only Worker release: no secrets file supplied; all existing Cloudflare Worker secrets are preserved/);
  assert.match(workflow, /BLOGGER_BLOG_ID_ARGS=\(\)/, "the platform editorial Blogger destination must remain optional");
  assert.match(workflow, /Preflight existing Worker secrets without changing them/);
  assert.match(workflow, /APP_CRYPTO_SECRET/);
  assert.match(workflow, /for name in BLOGGER_CLIENT_ID BLOGGER_CLIENT_SECRET; do/);
  assert.doesNotMatch(workflow, /for name in BLOGGER_CLIENT_ID BLOGGER_CLIENT_SECRET GEMINI_API_KEY VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY; do/);
  assert.match(workflow, /Optional Gemini AI is not configured; Blogger publishing remains available/);
  assert.match(workflow, /VAPID push secrets are incomplete/);
  assert.match(workflow, /Optional VAPID push configuration is internally consistent/);

});

test("D1 migrations remain separately opt-in and audit-only cannot migrate", () => {
  assert.match(workflow, /apply_d1_migrations:[\s\S]*?default:\s*false/);
  assert.match(workflow, /apply_blogger_video_migration:[\s\S]*?default:\s*false/);
  assert.match(workflow, /preflight_blogger_video_migration:[\s\S]*?default:\s*false/);
  assert.match(workflow, /audit_only:[\s\S]*?default:\s*false/);
  assert.match(workflow, /inputs\.audit_only.*inputs\.apply_d1_migrations|inputs\.apply_d1_migrations.*inputs\.audit_only/);
  assert.match(workflow, /inputs\.apply_blogger_video_migration.*inputs\.apply_d1_migrations/);
  assert.match(workflow, /preflight_blogger_video_migration.*audit_only/);
  assert.match(workflow, /Blogger video preflight-only mode requires audit-only=true and both migration inputs=false/);
});

test("Blogger video repair has an isolated opt-in path with read-only ownership preflight", () => {
  const preflight = workflow.indexOf("Read-only Blogger video migration and ownership preflight");
  const migration = workflow.indexOf("Correct legacy public video classification to Blogger-only");
  const nextMigration = workflow.indexOf("Apply universal Testagram identity migration", migration);
  assert.ok(preflight >= 0 && migration > preflight && nextMigration > migration);
  const preflightBlock = workflow.slice(preflight, migration);
  const migrationBlock = workflow.slice(migration, nextMigration);
  assert.match(preflightBlock, /if:.*inputs\.apply_blogger_video_migration.*inputs\.preflight_blogger_video_migration/);
  assert.match(preflightBlock, /SELECT post_key,owner_id,blog_id,blogger_post_id,content_html,has_video/);
  assert.match(preflightBlock, /LEFT JOIN blogger_post_owners/);
  assert.match(preflightBlock, /candidate_owner_mapping_audit/);
  assert.doesNotMatch(preflightBlock, /UPDATE |INSERT |DELETE |ALTER TABLE|wrangler deploy/i);
  assert.match(migrationBlock, /inputs\.apply_blogger_video_migration/);
  assert.doesNotMatch(migrationBlock, /preflight_blogger_video_migration/, "preflight-only must never trigger the D1 UPDATE migration");
  assert.match(migrationBlock, /20261221_blogger_only_video_reclassification\.sql/);
  assert.match(workflow, /isolated Blogger video migration cannot be combined with bulk D1 migrations or audit-only mode/);
  assert.match(workflow, /connected_blogs LIMIT 0/);
  assert.match(preflightBlock, /idx_blogger_public_posts_video_feed/);
  assert.match(preflightBlock, /lease_token,lease_expires_at,retry_after/);
  const identityMigration = workflow.slice(workflow.indexOf("Apply universal Testagram identity migration"), workflow.indexOf("Apply permanent Testagram handle migration"));
  assert.match(identityMigration, /inputs\.apply_d1_migrations/);
  assert.doesNotMatch(identityMigration, /apply_blogger_video_migration/);
  const deployStart = workflow.indexOf("Deploy Cloudflare Worker");
  assert.ok(deployStart > migration);
});

test("Worker release requires the active full Cloudflare parent zone before migrations and deployment", () => {
  const guard = workflow.indexOf("Verify Cloudflare parent zone mode before Worker release");
  const migrations = workflow.indexOf("Upgrade D1 for recursive social comment replies");
  const deployment = workflow.indexOf("Deploy Cloudflare Worker");
  assert.ok(guard >= 0 && guard < migrations && guard < deployment, "Parent-zone authority must be checked before any D1 migration or Worker deployment");
  assert.ok(workflow.includes("NS_CLOUDFLARE=$(dig +short NS blueski.top @1.1.1.1"));
  assert.ok(workflow.includes("NS_GOOGLE=$(dig +short NS blueski.top @8.8.8.8"));
  assert.match(workflow, /ZONE_TYPE.*full/);
  assert.match(workflow, /ZONE_STATUS.*active/);
  assert.match(workflow, /diff -u/);
  assert.match(workflow, /CLOUDFLARE_ZONE_ID/);
  assert.ok(workflow.includes("api.blueski.top"));
  assert.ok(workflow.includes('origin = "https://blueski.top"'));
  assert.ok(workflow.includes('ORIGIN="https://blueski.top"'));
  assert.doesNotMatch(workflow, /CLOUDFLARE_API_ZONE_ID/);
});

test("OAuth deployment verification receives the outputs it consumes", () => {
  assert.match(workflow, /CLIENT_ID_SHA256=\$\(printf '%s' "\$BLOGGER_CLIENT_ID" \| sha256sum/);
  assert.match(workflow, /echo "client_id_sha256=\$CLIENT_ID_SHA256" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /echo "oauth_client_valid=true" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /EXPECTED_CLIENT_ID_SHA256: \$\{\{ steps\.config_validation\.outputs\.client_id_sha256 \}\}/);
  assert.match(workflow, /steps\.config_validation\.outputs\.oauth_client_valid == 'true'/);
});

test("post-deploy Cloudflare checks reuse the normalized token from preflight", () => {
  for (const [name, nextName] of [
    ["Verify Worker custom domain is attached and enabled", "Verify all required Worker runtime secrets after atomic deployment"],
    ["Verify deployed D1 binding and Cron Trigger from Cloudflare control plane", "Verify live federation interoperability after Worker deployment"]
  ]) {
    const start = workflow.indexOf("- name: " + name);
    const end = workflow.indexOf("- name: " + nextName, start);
    assert.ok(start >= 0 && end > start, name + " must exist");
    const step = workflow.slice(start, end);
    assert.doesNotMatch(step, /secrets\.CLOUDFLARE_API_TOKEN/, name + " must not override the normalized token with an empty secret expression");
    assert.ok(step.includes('test -n "$CLOUDFLARE_API_TOKEN"'), name + " must fail clearly if the validated token is unavailable");
  }
});

test("production Worker releases require explicit manual dispatch and never run on main pushes", () => {
  const trigger = workflow.split("permissions:", 1)[0];
  assert.ok(trigger.includes("workflow_dispatch:"), "Worker release must remain manually dispatchable");
  assert.ok(!trigger.includes("push:"), "normal main pushes must never deploy the Worker or apply D1 migrations");
  assert.doesNotMatch(workflow, /Wait for same-commit release quality gates/,
    "manual Worker release must not depend on a same-commit push workflow gate");
  for (const input of ["apply_d1_migrations:", "apply_blogger_video_migration:", "preflight_blogger_video_migration:", "audit_only:", "sync_worker_secrets:"]) {
    assert.ok(trigger.includes(input), input + " must remain an explicit operator-controlled input");
  }
});

test("preserve the canonical public handle origin and route public discovery through the API Worker", () => {
  assert.ok(wrangler.includes('PUBLIC_HANDLE_ORIGIN = "https://blueski.top"'));
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/webfinger*"'));
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/nodeinfo*"'));
  assert.ok(workflow.includes("Require safe canonical federation route ownership before deployment"));
  assert.ok(workflow.includes("Verify canonical federation discovery routes are attached to flixnet-api"));
  assert.ok(workflow.includes('fetch(origin + "/.well-known/webfinger?resource="'));
  assert.ok(workflow.includes('fetch(origin + "/.well-known/nodeinfo"'));
});

test("optional VPS video ingestion is disabled until the full Tunnel, Access and HMAC secret set exists", () => {
  assert.match(workflow, /VPS_SECRET_NAMES=\(VIDEO_INGEST_URL VIDEO_INGEST_HMAC_KEY VIDEO_INGEST_ACCESS_CLIENT_ID VIDEO_INGEST_ACCESS_CLIENT_SECRET\)/);
  assert.match(workflow, /VPS ingestion secrets are only partially configured/);
  assert.match(worker, /if\(!e\.VIDEO_INGEST_URL\|\|!e\.VIDEO_INGEST_HMAC_KEY\|\|!e\.VIDEO_INGEST_ACCESS_CLIENT_ID\|\|!e\.VIDEO_INGEST_ACCESS_CLIENT_SECRET\)/);
  assert.match(vpsClient, /ingest\.blueski\.top/);
  assert.match(vpsClient, /CF-Access-Client-Id/);
  assert.match(vpsClient, /CF-Access-Client-Secret/);
  assert.match(vpsClient, /X-Testagram-Signature/);
  assert.match(vpsClient, /redirect: "manual"/);
});

test("Main owns the durable VPS quota, lease, Blogger revalidation and acknowledgment ordering", () => {
  assert.match(worker, /vps_video_ingest_global/);
  assert.match(worker, /blogger_vps_video_ingest_state/);
  assert.match(worker, /blogger_vps_video_ingest_candidates/);
  assert.match(worker, /processVpsVideoCandidates\(e\)/);
  assert.match(worker, /LIMIT 10/);
  assert.match(worker, /offset\+=5/);
  assert.match(worker, /datetime\('now','-30 minutes'\)/);
  assert.match(worker, /1800\*\(1 << MIN\(failure_count,1\)\)/);
  assert.match(worker, /blogger_post_owners/);
  assert.match(worker, /isBloggerVideoPost\(post\)/);
  const dispatchStart = worker.indexOf("async function dispatchVpsVideoIngestion");
  const candidateQueueWrite = worker.indexOf("INSERT INTO blogger_vps_video_ingest_candidates", dispatchStart);
  const durableAck = worker.indexOf("await acknowledgeVpsVideoManifest", dispatchStart);
  const verifierStart = worker.indexOf("async function processVpsVideoCandidates", dispatchStart);
  const publicPromotion = worker.indexOf("INSERT INTO blogger_public_posts", verifierStart);
  assert.ok(candidateQueueWrite >= 0 && candidateQueueWrite < durableAck && durableAck < verifierStart && verifierStart < publicPromotion,
    "Main must commit candidate metadata to D1 before acknowledging the VPS, then verify Blogger before public-feed promotion");
  assert.match(vpsClient, /MAX_TTL_MS = 4 \* 60 \* 60 \* 1000/);
  assert.match(vpsClient, /MAX_MANIFEST_BYTES = 256 \* 1024/);
});

test("VPS ingestion state migration and protocol tests are part of the controlled Worker release", () => {
  assert.ok(workflow.includes("20261221_vps_video_ingest_state.sql"));
  assert.ok(workflow.includes("blogger_vps_video_ingest_state"));
  assert.ok(workflow.includes("npm run test:vps-video-ingest"));
  const migration = readFileSync(new URL("../worker/migrations/20261221_vps_video_ingest_state.sql", import.meta.url), "utf8");
  assert.ok(migration.includes("PRIMARY KEY (user_id, blog_id)"));
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS blogger_vps_video_ingest_candidates"));
  assert.ok(migration.includes("expires_at TEXT NOT NULL"));
});

test("federation never routes through the VPS and production source has no legacy public domain", () => {
  const federation = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
  assert.doesNotMatch(federation, /VIDEO_INGEST|ingest\.blueski\.top/);
  assert.doesNotMatch(wrangler + workflow + worker + federation, /testagram\.site/i);
});
