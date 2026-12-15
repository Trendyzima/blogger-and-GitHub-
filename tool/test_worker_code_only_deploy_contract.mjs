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
});

test("D1 migrations remain separately opt-in and audit-only cannot migrate", () => {
  assert.match(workflow, /apply_d1_migrations:[\s\S]*?default:\s*false/);
  assert.match(workflow, /audit_only:[\s\S]*?default:\s*false/);
  assert.match(workflow, /inputs\.audit_only.*inputs\.apply_d1_migrations|inputs\.apply_d1_migrations.*inputs\.audit_only/);
});

test("OAuth deployment verification receives the outputs it consumes", () => {
  assert.match(workflow, /CLIENT_ID_SHA256=\$\(printf '%s' "\$BLOGGER_CLIENT_ID" \| sha256sum/);
  assert.match(workflow, /echo "client_id_sha256=\$CLIENT_ID_SHA256" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /echo "oauth_client_valid=true" >> "\$GITHUB_OUTPUT"/);
  assert.match(workflow, /EXPECTED_CLIENT_ID_SHA256: \$\{\{ steps\.config_validation\.outputs\.client_id_sha256 \}\}/);
  assert.match(workflow, /steps\.config_validation\.outputs\.oauth_client_valid == 'true'/);
});
