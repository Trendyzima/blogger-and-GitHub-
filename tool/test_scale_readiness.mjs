import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker,schema,wrangler,scaleContract,webhook,webhookSmoke,previewWorkflow,ciWorkflow] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.toml", import.meta.url), "utf8"),
  readFile(new URL("../docs/MILLION_MEMBER_SCALE_AND_SOCIAL_INTEGRATION.md", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/blueski-event-orchestrator.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/verify-blueski-event-orchestrator.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/inspect-cloudflare-preview-build.yml", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/testagram-ci.yml", import.meta.url), "utf8"),
]);

test("production edge admission limiters are bound for API writes, federation and Blogger", () => {
  for (const binding of ["API_RATE_LIMITER", "FEDERATION_RATE_LIMITER", "BLOGGER_RATE_LIMITER"]) {
    assert.match(wrangler, new RegExp("name = \"" + binding + "\""));
    assert.ok(worker.includes(binding), "Worker must consume " + binding);
  }
  assert.ok(worker.includes(`edge.limit({key:await digest(scope+"|"+subject),delta})`));
});

test("D1 fallback rate-limit buckets are hashed, indexed and bounded by scheduled cleanup", () => {
  assert.ok(worker.includes(`const bucket=await digest(scope+"|"+subject)`));
  assert.match(schema, /CREATE TABLE IF NOT EXISTS rate_limits\(bucket_key TEXT PRIMARY KEY/);
  assert.match(schema, /idx_rate_limits_window ON rate_limits\(window_start\)/);
  assert.match(worker, /DELETE FROM rate_limits WHERE window_start</);
  assert.match(worker, /now-172800/);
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
  assert.ok(webhook.includes("ref: 26d908dc6847866c2f74544be9cb34950b9da9f5"), "the mesh must use the immutable verifier with payload-size and media-reference validation");
  assert.equal((webhook.match(/repository: Trendyzima\/testagram-api\n\s+ref: c271b06df4b2903973ffde45ea03c43fc22b5f89/g) || []).length, 2, "validation and matrix jobs must use the same immutable API registry revision");
  assert.ok(!webhook.includes("repository: Trendyzima/testagram-api\n          ref: main"), "the matrix must not drift to a mutable API registry");
  assert.ok(webhook.includes("cancel-in-progress: ${{ github.event_name == 'workflow_call' || github.event_name == 'push' }}"), "superseded producer push checks should be coalesced");
  assert.ok(webhook.includes("Checked commit: $actual_commit"), "each node's actual checked revision must be recorded");
  assert.ok(previewWorkflow.includes('      - "worker/**"') && previewWorkflow.includes('      - "src/**"') && previewWorkflow.includes('      - "wrangler.toml"'), "Cloudflare preview verification should run only for deployable source/config changes");
  assert.ok(!previewWorkflow.includes('      - "docs/**"'), "documentation-only changes must not wait for a Cloudflare preview build");
  assert.ok(ciWorkflow.includes("HTTP-only smoke checks"), "Main CI should use non-browser HTTP smoke checks");
  assert.ok(!ciWorkflow.includes("Playwright") && !ciWorkflow.includes("Chromium"), "Main CI must not invoke browser automation");
  assert.ok(ciWorkflow.includes("repository: Trendyzima/actions-rank\\n          ref: 8f377e714e5dc8d20981ca3dff1ebb41e40d8417"), "Main CI must use the merged Actions Rank contract verifier that allows its Main push caller");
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
