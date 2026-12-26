import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const productionWorker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const stagingEntry = readFileSync(new URL("../blueski-staging-worker.ts", import.meta.url), "utf8");
const config = readFileSync(new URL("../wrangler.blueski.toml", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/deploy-blueski-api.yml", import.meta.url), "utf8");
const ciWorkflow = readFileSync(new URL("../.github/workflows/testagram-ci.yml", import.meta.url), "utf8");

test("Blueski staging Worker is a separate workers.dev service with no production routes or schedules", () => {
  assert.match(config, /^name = "blueski-api-staging"$/m);
  assert.match(config, /^main = "blueski-staging-worker.ts"$/m);
  assert.match(config, /^workers_dev = true$/m);
  assert.match(config, /^TESTAGRAM_SERVICE_NAME = "blueski-api"$/m);
  const productionConfig = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(productionConfig, /^name = "blueski-api"$/m);
  assert.doesNotMatch(productionConfig, /blueski-api-staging/);
  assert.doesNotMatch(config, /^name = "blueski-api"$/m, "staging must never share the production Worker script name");
  assert.match(config, /^TESTAGRAM_STAGING_MODE = "true"$/m);
  assert.doesNotMatch(config, /^routes\s*=/m);
  assert.doesNotMatch(config, /^\[\[d1_databases\]\]/m, "staging must not bind any existing or production database");
  assert.doesNotMatch(config, /flixnet-social|database_id/i);
  assert.doesNotMatch(config, /^\[triggers\]/m, "staging must not schedule background jobs");
});

test("staging wrapper protects every request and reports blueski-api identity without changing production Worker source", () => {
  assert.match(stagingEntry, /function stagingRequestAuthorized/);
  assert.match(stagingEntry, /TESTAGRAM_STAGING_ACCESS_TOKEN/);
  assert.match(stagingEntry, /service: "blueski-api"/);
  assert.match(stagingEntry, /mainWorker\.fetch/);
  assert.doesNotMatch(productionWorker, /TESTAGRAM_STAGING_ACCESS_TOKEN|TESTAGRAM_SERVICE_NAME/,
    "staging-only access controls and identity must not alter the authoritative production Worker source");
  const optionsHandler = productionWorker.indexOf('if(r.method==="OPTIONS")');
  const capabilitiesRoute = productionWorker.indexOf('if(p==="/api/capabilities"&&r.method==="GET")');
  const federationDispatch = productionWorker.indexOf("const federationPath=");
  assert.ok(optionsHandler >= 0 && optionsHandler < capabilitiesRoute && capabilitiesRoute < federationDispatch, "CORS preflight must remain first and public capabilities must precede crypto-dependent federation dispatch");
});

test("staging deployment is manual and treats the existing encryption root as optional", () => {
  const trigger = workflow.split("permissions:", 1)[0];
  assert.match(trigger, /workflow_dispatch:/);
  assert.ok(trigger.includes("push:"), "staging should deploy on approved main changes");
  assert.ok(trigger.includes("branches: [main]"));
  assert.ok(trigger.includes('"blueski-staging-worker.ts"'));
  assert.ok(trigger.includes('"wrangler.blueski.toml"'));
  assert.match(workflow, /APP_CRYPTO_SECRET: \$\{\{ secrets\.APP_CRYPTO_SECRET \}\}/);
  assert.match(workflow, /Fail fast when required repository secrets are missing/);
  assert.match(workflow, /Missing required repository secrets/);
  assert.match(workflow, /BLOGGER_CLIENT_ID: \$\{\{ secrets\.BLOGGER_CLIENT_ID \}\}/);
  assert.match(workflow, /BLOGGER_CLIENT_SECRET: \$\{\{ secrets\.BLOGGER_CLIENT_SECRET \}\}/);
  assert.match(workflow, /BLOGGER_CLIENT_ID=\$\(printf '%s' "\$BLOGGER_CLIENT_ID" \| tr -d/);
  assert.match(workflow, /export BLOGGER_CLIENT_ID BLOGGER_CLIENT_SECRET/);
  assert.match(workflow, /malformed after whitespace normalization/);
  assert.match(workflow, /BLOGGER_BLOG_ID: \$\{\{ secrets\.BLOGGER_BLOG_ID \}\}/);
  assert.match(workflow, /resolve_blogger_blog_id\.py/);
  assert.match(workflow, /member-owned blogs remain the publishing authority/);
  assert.match(workflow, /if \(process\.env\.APP_CRYPTO_SECRET\?\.trim\(\)\) secrets\.APP_CRYPTO_SECRET/);
  assert.match(workflow, /crypto-dependent operations remain unapproved and must fail closed/);
  assert.match(workflow, /BLUESKI_STAGING_CRYPTO_ROOT_PRESENT=true/);
  assert.match(workflow, /BLUESKI_STAGING_CRYPTO_ROOT_PRESENT=false/);
  assert.doesNotMatch(readFileSync(new URL("../wrangler.blueski.toml", import.meta.url), "utf8"), /required\s*=\s*\[\s*"APP_CRYPTO_SECRET"\s*\]/);
  assert.match(workflow, /cryptographic_configuration_unavailable/);
  assert.match(workflow, /securely degraded/);
  assert.doesNotMatch(workflow, /APP_CRYPTO_SECRET must be the exact existing encryption root/);
  assert.match(workflow, /TESTAGRAM_STAGING_ACCESS_TOKEN: stagingAccessToken/);
  assert.match(workflow, /Invalid optional VAPID pair omitted from isolated staging/);
  assert.match(workflow, /Incomplete optional VAPID pair omitted from isolated staging/);
  assert.match(workflow, /unset TESTAGRAM_VAPID_PUBLIC_KEY TESTAGRAM_VAPID_PRIVATE_KEY/);
});

test("staging has no database, legacy ciphertext access or production-domain mutation", () => {
  assert.doesNotMatch(config, /d1_databases|flixnet-social|database_id/i);
  assert.doesNotMatch(stagingEntry, /\bDB\b|verifyExistingCryptoRoot|encrypted_refresh_token|crypto-compat|flixnet-social-platform-v1/);
  assert.doesNotMatch(workflow, /d1\/database|CLOUDFLARE_D1_DATABASE_ID|flixnet-social|crypto-compat|workers\/domains|workers\/routes|zones\?name=blueski\.top/);
  assert.match(workflow, /workers\/subdomain/);
  assert.match(workflow, /wrangler deploy --name blueski-api-staging --config wrangler\.blueski\.toml/);
  assert.match(workflow, /zero D1 bindings/);
  assert.match(workflow, /Authorization: Bearer \$BLUESKI_STAGING_ACCESS_TOKEN/);
  assert.match(workflow, /blueski-api-staging\.\$SUBDOMAIN\.workers\.dev/);
  assert.match(ciWorkflow, /Bundle isolated Blueski staging Worker without deployment/);
  assert.match(ciWorkflow, /wrangler deploy --dry-run --config wrangler\.blueski\.toml/);
});

test("staging verifies immutable identity, health and public capability contract without D1", () => {
  for (const required of [
    "/__testagram/version",
    "/health",
    "/api/capabilities",
    "TESTAGRAM_WORKER_SOURCE_FINGERPRINT",
    "HEAD:blueski-staging-worker.ts",
    "sha256sum wrangler.blueski.toml",
    "workers/scripts/blueski-api-staging/settings",
    "workers/scripts/blueski-api-staging/schedules",
    "APP_CRYPTO_SECRET",
    "crypto-dependent operations remain unapproved and must fail closed",
    "BLOGGER_CLIENT_ID",
    "BLOGGER_CLIENT_SECRET",
  ]) assert.ok(workflow.includes(required), "missing staging verification: " + required);
});
