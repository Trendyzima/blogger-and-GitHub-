import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const config = readFileSync(new URL("../wrangler.blueski.toml", import.meta.url), "utf8");
const workflow = readFileSync(new URL("../.github/workflows/deploy-blueski-api.yml", import.meta.url), "utf8");

test("Blueski staging Worker is a separate workers.dev service with no production routes", () => {
  assert.match(config, /^name = "blueski-api"$/m);
  assert.match(config, /^workers_dev = true$/m);
  assert.doesNotMatch(config, /^routes\s*=/m);
  assert.match(config, /TESTAGRAM_SERVICE_NAME = "blueski-api"/);
  assert.match(config, /binding = "DB"[\s\S]*?database_name = "flixnet-social"/);
  assert.match(config, /database_id = "REPLACE-WITH-D1-DATABASE-ID"/);
  assert.doesNotMatch(config, /^\[triggers\]/m, "staging must not schedule background jobs against production D1");
  assert.match(config, /TESTAGRAM_STAGING_MODE = "true"/);
});

test("Worker health and immutable identity report the configured service while preserving legacy default", () => {
  assert.match(worker, /TESTAGRAM_SERVICE_NAME\?:string/);
  assert.equal((worker.match(/service:e\.TESTAGRAM_SERVICE_NAME\|\|"flixnet-api"/g) || []).length, 3);
  assert.match(worker, /TESTAGRAM_STAGING_ACCESS_TOKEN\?:string/);
  assert.match(worker, /function stagingRequestAuthorized/);
  assert.match(worker, /TESTAGRAM_STAGING_MODE!=="true"/);
});

test("staging deployment is manually triggered and requires the existing encryption root", () => {
  const trigger = workflow.split("permissions:", 1)[0];
  assert.match(trigger, /workflow_dispatch:/);
  assert.doesNotMatch(trigger, /push:/);
  assert.match(workflow, /APP_CRYPTO_SECRET: \$\{\{ secrets\.APP_CRYPTO_SECRET \}\}/);
  assert.match(workflow, /BLOGGER_CLIENT_ID: \$\{\{ secrets\.BLOGGER_CLIENT_ID \}\}/);
  assert.match(workflow, /BLOGGER_CLIENT_SECRET: \$\{\{ secrets\.BLOGGER_CLIENT_SECRET \}\}/);
  assert.match(workflow, /BLOGGER_BLOG_ID: \\${{ secrets\\.BLOGGER_BLOG_ID \\}}/);
  assert.match(workflow, /resolve_blogger_blog_id\\.py/);
  assert.match(workflow, /member-owned blogs remain the publishing authority/);
  assert.match(workflow, /APP_CRYPTO_SECRET must be the exact existing encryption root/);
  assert.match(workflow, /randomBytes\(32\)/);
  assert.match(workflow, /TESTAGRAM_STAGING_ACCESS_TOKEN: stagingAccessToken/);
});

test("staging uses existing D1 and does not migrate or mutate production routing", () => {
  assert.match(workflow, /d1\/database\?name=flixnet-social/);
  assert.match(workflow, /workers\/subdomain/);
  assert.match(workflow, /wrangler deploy --config wrangler\.blueski\.toml/);
  assert.doesNotMatch(workflow, /wrangler d1 execute|migrations apply/i);
  assert.match(workflow, /api\.blueski\.top.*flixnet-api/);
  assert.match(workflow, /webfinger.*flixnet-api/);
  assert.match(workflow, /nodeinfo.*flixnet-api/);
  assert.match(workflow, /zero staging Cron schedules/);
  assert.match(workflow, /Authorization: Bearer \$BLUESKI_STAGING_ACCESS_TOKEN/);
  assert.match(workflow, /blueski-api\.\$SUBDOMAIN\.workers\.dev/);
});

test("staging verifies immutable identity, cryptographic health, D1, Cron and secrets", () => {
  for (const required of [
    "/__testagram/version",
    "/health",
    "/api/capabilities",
    "TESTAGRAM_WORKER_SOURCE_FINGERPRINT",
    "workers/scripts/blueski-api/settings",
    "workers/scripts/blueski-api/schedules",
    "APP_CRYPTO_SECRET",
    "BLOGGER_CLIENT_ID",
    "BLOGGER_CLIENT_SECRET",
  ]) assert.ok(workflow.includes(required), "missing staging verification: " + required);
});
