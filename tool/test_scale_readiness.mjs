import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker,schema,wrangler,scaleContract,webhook,webhookSmoke,ciWorkflow,deployWorkflow,previewWorkflow,eventOrchestrator,fusionAdapter,cryptoAudit] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.toml", import.meta.url), "utf8"),
  readFile(new URL("../docs/MILLION_MEMBER_SCALE_AND_SOCIAL_INTEGRATION.md", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/blueski-event-orchestrator.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/verify-blueski-event-orchestrator.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/testagram-ci.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/inspect-cloudflare-preview-build.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/blueski-event-orchestrator.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/fusion-mesh-adapter.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/crypto-root-audit.yml", import.meta.url), "utf8"),
]);

test("Main CI uses HTTP-only smoke checks and never invokes browser automation", () => {
  assert.ok(ciWorkflow.includes("HTTP-only smoke checks"));
  assert.ok(!ciWorkflow.includes("Playwright") && !ciWorkflow.includes("Chromium"));
});

test("Cloudflare Worker preview checks follow the current PR branch and deployable paths", () => {
  assert.ok(previewWorkflow.includes("github.event.pull_request.head.ref || github.ref_name"));
  assert.ok(previewWorkflow.includes('      - "worker/**"'));
  assert.ok(previewWorkflow.includes('      - "wrangler.toml"'));
  assert.ok(!previewWorkflow.includes('      - "docs/**"'));
});

test("Main ten-node orchestrator pins current immutable Actions Rank and API revisions", () => {
  assert.ok(eventOrchestrator.includes("ref: a90fdc0334927a3e858c63bf2314ad79f6fcd5b4"));
  assert.ok(eventOrchestrator.includes("ref: c9db89d837b661961417ee5bf9ab89972e8afa09"));
  assert.ok(eventOrchestrator.includes("inputs.source_commit"));
  assert.ok(eventOrchestrator.includes("cancel-in-progress: false"));
  assert.ok(!eventOrchestrator.includes("26d908dc6847866c2f74544be9cb34950b9da9f5"));
  assert.ok(!eventOrchestrator.includes("c271b06df4b2903973ffde45ea03c43fc22b5f89"));
  assert.ok(fusionAdapter.includes("reusable-fusion-check.yml@68d0df9df6811b34bb85cac00b67c68a1da402a0"));
});


test("production Worker identity compares immutable source separately from repository commit", () => {
  assert.ok(cryptoAudit.includes("currentMainSourceMatch = body.sourceFingerprint === process.env.EXPECTED_WORKER_SOURCE_FINGERPRINT"));
  assert.ok(cryptoAudit.includes("buildCommitMatch = body.buildSha === process.env.GITHUB_SHA"));
  assert.ok(cryptoAudit.includes("&& !currentMainSourceMatch"));
  assert.ok(cryptoAudit.includes("Build SHA is older than Main because intervening commits did not change worker/ or wrangler.toml"));
});

test("production Worker cutover is separately approved and uses fail-closed optional secret staging", () => {
  assert.match(deployWorkflow, /deploy_worker:[\s\S]*?default: false/);
  assert.match(deployWorkflow, /sync_worker_secrets:[\s\S]*?default: false/);
  assert.match(deployWorkflow, /audit_only:[\s\S]*?default: false/);
  assert.ok(deployWorkflow.includes("node --experimental-strip-types scripts/prepare_worker_secrets.mjs"));
  assert.ok(deployWorkflow.includes("generativelanguage.googleapis.com/v1beta/models"));
  assert.ok(deployWorkflow.includes("unset GEMINI_API_KEY"));
  assert.ok(deployWorkflow.includes("incomplete optional VAPID pair"));
  assert.ok(deployWorkflow.includes('PRODUCTION_WORKER_SERVICE="blogger-and-github"'));
  assert.ok(deployWorkflow.includes('npx wrangler deploy --name "$PRODUCTION_WORKER_SERVICE"'));
  assert.ok(deployWorkflow.includes("No route transfer was attempted"));
  assert.ok(deployWorkflow.includes("TARGET_WORKER_EXISTS"));
  assert.ok(deployWorkflow.includes('jq \'length\' /tmp/testagram-worker-secrets.json'));
  assert.ok(!deployWorkflow.includes("configure both keys or neither before deployment"));
});

test("production edge admission limiters are bound for API writes, federation and Blogger", () => {
  for (const binding of ["API_RATE_LIMITER", "FEDERATION_RATE_LIMITER", "BLOGGER_RATE_LIMITER"]) {
    assert.match(wrangler, new RegExp("name = \"" + binding + "\""));
    assert.ok(worker.includes(binding), "Worker must consume " + binding);
  }
  assert.ok(worker.includes(`edge.limit({key:await digest(scope+"|"+subject),delta})`));
});

test("rate-limit admission uses shared edge bindings and a bounded isolate fallback without per-request D1 writes", () => {
  assert.ok(worker.includes("const authQuotaFallbackBuckets=new Map<string,{windowStart:number;hits:number}>()"));
  assert.ok(worker.includes("const windowStart=Math.floor(now/windowSeconds)*windowSeconds"));
  assert.ok(worker.includes("if(authQuotaFallbackBuckets.size>5000)"));
  assert.ok(worker.includes("while(authQuotaFallbackBuckets.size>5000)"));
  assert.ok(worker.includes(`edge.limit({key:await digest(scope+"|"+subject),delta})`));
  assert.ok(worker.includes("return localAuthQuotaRateLimit(scope,subject,limit,windowSeconds,now)"));
  const rateLimitedBody = worker.slice(worker.indexOf("async function rateLimited("), worker.indexOf("async function reconcileMediaUploadJobs("));
  assert.doesNotMatch(rateLimitedBody, /INSERT INTO rate_limits|UPDATE rate_limits/);
});

test("capacity contract explicitly separates a target from measured production capacity", () => {
  assert.match(scaleContract, /does not claim a measured million-member capacity/);
  assert.match(scaleContract, /1k, 5k and 10k peak requests\/second/);
  assert.match(scaleContract, /No capacity claim or social integration is complete/);
  assert.match(scaleContract, /NOT currently covered by the ActivityPub adapter/);
});


test("Main owns the bounded, read-only ten-node GitHub webhook orchestrator", () => {
  assert.ok(webhook.includes("workflow_call:"), "other repositories must call Main's reusable workflow");
  assert.ok(webhookSmoke.includes("uses: ./.github/workflows/blueski-event-orchestrator.yml"));
  assert.ok(webhookSmoke.includes("github.event.pull_request.head.sha || github.sha"));
  assert.ok(webhook.includes("repository_dispatch:"), "approved external control-plane dispatch remains available");
  assert.ok(webhook.includes("push:"), "Main repository changes must trigger the orchestrator");
  assert.ok(webhook.includes("repository-event-v1.schema.json"));
  assert.ok(webhook.includes("Producer commit mismatch"));
  assert.ok(webhook.includes("push producer mismatch"));
  assert.ok(webhook.includes("repository.replace('/', ':')"), "correlation IDs must satisfy the canonical schema character allowlist");
  assert.ok(webhook.includes("ref: a90fdc0334927a3e858c63bf2314ad79f6fcd5b4"), "the mesh must use the immutable verifier with payload-size and media-reference validation");
  assert.equal((webhook.match(/repository: Trendyzima\/testagram-api\n\s+ref: c9db89d837b661961417ee5bf9ab89972e8afa09/g) || []).length, 2, "validation and matrix jobs must use the same immutable API registry revision");
  assert.ok(!webhook.includes("repository: Trendyzima/testagram-api\n          ref: main"), "the matrix must not drift to a mutable API registry");
  assert.ok(webhook.includes("cancel-in-progress: false"), "in-flight producer checks must not be cancelled");
  assert.ok(webhook.includes("Checked commit: $actual_commit"), "each node's actual checked revision must be recorded");
  assert.ok(!webhook.includes("payload_ref"), "push events must not carry external media references");
  assert.ok(webhook.includes("max-parallel: 2"));
  assert.ok(webhook.includes("timeout-minutes: 8"));
  assert.ok(webhook.includes("permissions:\n  contents: read"));
  assert.equal((webhook.match(/node_id:/g) || []).length, 10);
  assert.ok(!webhook.includes("contents: write"));
  assert.ok(!webhook.includes("secrets."));
  assert.ok(!webhook.includes("post.created"));
  assert.ok(!webhook.includes("like.created"));
});
