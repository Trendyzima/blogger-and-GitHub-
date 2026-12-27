import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const workflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");

test("Workers Builds generates runtime identity from its injected commit SHA and exact Git source fingerprint", () => {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const buildScript = join(root, "worker", "generate-build-identity.mjs");
  const workerTree = execFileSync("git", ["rev-parse", "HEAD:worker"], { cwd: root, encoding: "utf8" }).trim();
  const wranglerBlob = execFileSync("git", ["rev-parse", "HEAD:wrangler.toml"], { cwd: root, encoding: "utf8" }).trim();
  const expectedFingerprint = createHash("sha256").update(workerTree + "\n" + wranglerBlob + "\n").digest("hex");
  const outputDir = mkdtempSync(join(tmpdir(), "blueski-worker-identity-"));
  const outputPath = join(outputDir, "build-identity.ts");
  const commitSha = "a".repeat(40);
  try {
    const result = spawnSync(process.execPath, [buildScript], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, WORKERS_CI_COMMIT_SHA: commitSha, GITHUB_SHA: "", WORKER_BUILD_IDENTITY_OUTPUT: outputPath },
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = readFileSync(outputPath, "utf8");
    assert.ok(generated.includes(commitSha));
    assert.ok(generated.includes(expectedFingerprint));
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test("Wrangler invokes the identity generator before every deploy and the Worker exposes its generated identity", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const generator = readFileSync(new URL("../worker/generate-build-identity.mjs", import.meta.url), "utf8");
  assert.ok(wrangler.includes("[build]"));
  assert.ok(wrangler.includes('command = "node worker/generate-build-identity.mjs"'));
  assert.ok(generator.includes("WORKERS_CI_COMMIT_SHA"));
  assert.ok(generator.includes("GITHUB_SHA"));
  assert.ok(generator.includes("HEAD:worker"));
  assert.ok(generator.includes("HEAD:wrangler.toml"));
  assert.ok(worker.includes("WORKER_BUILD_IDENTITY"));
  assert.ok(worker.includes("e.TESTAGRAM_BUILD_SHA||WORKER_BUILD_IDENTITY.buildSha"));
  assert.ok(worker.includes("e.TESTAGRAM_WORKER_SOURCE_FINGERPRINT||WORKER_BUILD_IDENTITY.sourceFingerprint"));
});

test("Worker deployment preserves existing Cloudflare secrets by default", () => {
  assert.match(workflow, /sync_worker_secrets:[\s\S]*?default:\s*false/);
  assert.match(workflow, /Validate and stage approved Worker secrets[\s\S]*?if:\s*\$\{\{\s*!inputs\.audit_only\s*&&\s*inputs\.sync_worker_secrets\s*\}\}/);
  assert.match(workflow, /if \[\[ "\$\{\{ inputs\.sync_worker_secrets \}\}" == "true" \]\]; then[\s\S]*?wrangler deploy --name "\$PRODUCTION_WORKER_SERVICE" --secrets-file[\s\S]*?else[\s\S]*?wrangler deploy --name "\$PRODUCTION_WORKER_SERVICE"/);
  assert.match(workflow, /Code-only Worker release: no secrets file supplied; all existing Cloudflare Worker secrets are preserved/);
  assert.match(workflow, /BLOGGER_BLOG_ID_ARGS=\(\)/, "the platform editorial Blogger destination must remain optional");
  assert.match(workflow, /Preflight existing Worker secrets without changing them/);
  assert.match(workflow, /APP_CRYPTO_SECRET/);
  assert.match(workflow, /Cannot deploy to \$PRODUCTION_WORKER_SERVICE: its persistent APP_CRYPTO_SECRET root is absent/);
  assert.match(workflow, /DEPLOY_WORKER: \$\{\{ inputs\.deploy_worker \}\}/);
  assert.match(workflow, /Cannot deploy to \$PRODUCTION_WORKER_SERVICE: its persistent APP_CRYPTO_SECRET root is absent/);
  assert.match(workflow, /for name in BLOGGER_CLIENT_ID BLOGGER_CLIENT_SECRET; do/);
  assert.doesNotMatch(workflow, /for name in BLOGGER_CLIENT_ID BLOGGER_CLIENT_SECRET GEMINI_API_KEY VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY; do/);
  assert.match(workflow, /Optional Gemini AI is not configured; Blogger publishing remains available/);
  assert.match(workflow, /incomplete optional VAPID pair/);
  assert.match(workflow, /keep Web Push disabled/);
  assert.match(workflow, /Optional VAPID binding names are internally consistent/);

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
  assert.match(workflow, /audit_only:[\s\S]*?default: false/, "manual Worker release must default to production mode while audit-only remains explicitly selectable");
  for (const input of ["apply_d1_migrations:", "apply_blogger_video_migration:", "preflight_blogger_video_migration:", "audit_only:", "sync_worker_secrets:"]) {
    assert.ok(trigger.includes(input), input + " must remain an explicit operator-controlled input");
  }
});

test("canonical Blueski public handle origin and discovery routes stay on Main", () => {
  assert.ok(wrangler.includes('PUBLIC_HANDLE_ORIGIN = "https://blueski.top"'));
  assert.ok(wrangler.includes('APP_ORIGIN = "https://blueski.top"'));
  assert.ok(wrangler.includes('FEDERATION_ORIGIN = "https://api.blueski.top"'));
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/webfinger*"'));
  assert.ok(wrangler.includes('pattern = "blueski.top/.well-known/nodeinfo*"'));
  assert.doesNotMatch(wrangler, /testagram\\.site/, "retired domain must not be advertised in Worker configuration");
});

test("Worker release embeds immutable source identity and verifies it after deployment", () => {
  assert.match(workflow, /TESTAGRAM_BUILD_SHA:\$GITHUB_SHA/);
  assert.match(workflow, /TESTAGRAM_WORKER_SOURCE_FINGERPRINT:\$WORKER_SOURCE_FINGERPRINT/);
  assert.match(workflow, /git rev-parse HEAD:worker/);
  assert.match(workflow, /git rev-parse HEAD:wrangler\.toml/);
  assert.match(workflow, /Verify deployed Worker source fingerprint/);
  assert.match(workflow, /\.sourceFingerprint == \$fingerprint/);
  assert.match(workflow, /\.buildSha == \$sha/);
});


test("Pages release gate fails fast on a deployed Worker with unavailable cryptographic configuration", () => {
  const pagesWorkflow = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  assert.match(pagesWorkflow, /HEALTH_BODY=\$\(mktemp\)/);
  assert.match(pagesWorkflow, /API_HEALTH_STATUS=\$\(curl --silent --show-error --max-time 15 -o "\$HEALTH_BODY" -w/);
  assert.match(pagesWorkflow, /API_HEALTH_STATUS=000/);
  assert.match(pagesWorkflow, /API_HEALTH=\$\(cat "\$HEALTH_BODY"\)/);
  assert.match(pagesWorkflow, /\.error == "cryptographic_configuration_unavailable"/);
  assert.match(pagesWorkflow, /BLOCK: api\.blueski\.top Worker is deployed but its cryptographic runtime configuration is unavailable/);
  assert.match(pagesWorkflow, /do not generate or rotate a replacement root/);
  assert.match(pagesWorkflow, /exit 1/);
  assert.match(pagesWorkflow, /HTTP=\$API_HEALTH_STATUS/);
});
