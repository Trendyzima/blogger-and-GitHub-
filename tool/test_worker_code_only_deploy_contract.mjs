import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");

test("Worker deployment preserves existing Cloudflare secrets by default", () => {
  assert.match(workflow, /sync_worker_secrets:[\s\S]*?default:\s*false/);
  assert.match(workflow, /Validate and stage approved Worker secrets[\s\S]*?if:\s*\$\{\{\s*!inputs\.audit_only\s*&&\s*inputs\.sync_worker_secrets\s*\}\}/);
  assert.match(workflow, /if \[\[ "\$\{\{ inputs\.sync_worker_secrets \}\}" == "true" \]\]; then[\s\S]*?wrangler deploy --secrets-file[\s\S]*?else[\s\S]*?wrangler deploy --var/);
  assert.match(workflow, /Code-only Worker release: no secrets file supplied; all existing Cloudflare Worker secrets are preserved/);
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
  assert.match(workflow, /audit_only:[\s\S]*?default:\s*false/);
  assert.match(workflow, /inputs\.audit_only.*inputs\.apply_d1_migrations|inputs\.apply_d1_migrations.*inputs\.audit_only/);
});

test("Worker custom-domain release requires the exact active Cloudflare API child-zone delegation before migrations", () => {
  const guard = workflow.indexOf("Verify Cloudflare child zone is active and authoritative before Worker release");
  const migrations = workflow.indexOf("Upgrade D1 for recursive social comment replies");
  const deployment = workflow.indexOf("Deploy Cloudflare Worker");
  assert.ok(guard >= 0 && guard < migrations && guard < deployment, "API child-zone DNS authority must be checked before any D1 migration or Worker deployment");
  assert.match(workflow, /AUTHORITATIVE_NS=\$\(dig \+short NS api\.flixnet\.testagram\.site/);
  assert.match(workflow, /ZONE_STATUS" == "active"/);
  assert.match(workflow, /diff -u <\(printf '%s\\n' "\$EXPECTED_NS"\)/);
  assert.match(workflow, /CLOUDFLARE_API_ZONE_ID/);
  assert.doesNotMatch(workflow, /dig \+short NS testagram\.site/);
});

test("OAuth deployment verification receives the outputs it consumes", () => {
  assert.match(workflow, /CLIENT_ID_SHA256=\$\(printf '%s' "\$BLOGGER_CLIENT_ID" \| sha256sum/);
  assert.match(workflow, /echo "client_id_sha256=\$CLIENT_ID_SHA256" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /echo "oauth_client_valid=true" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /EXPECTED_CLIENT_ID_SHA256: \$\{\{ steps\.config_validation\.outputs\.client_id_sha256 \}\}/);
  assert.match(workflow, /steps\.config_validation\.outputs\.oauth_client_valid == 'true'/);
});
