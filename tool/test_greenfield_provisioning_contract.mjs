import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const provision = read("../.github/workflows/provision-blueski-greenfield.yml");
const deploy = read("../.github/workflows/deploy-worker.yml");
const wrangler = read("../wrangler.toml");
const audit = read("../tool/audit-production-d1.sh");
const packageJson = JSON.parse(read("../package.json"));

test("provisioning is restricted to the new Cloudflare account owner", () => {
  assert.ok(provision.includes('/user'));
  assert.ok(provision.includes('/accounts/$ACCOUNT_ID/members'));
  assert.match(provision, /momanyitrendy@gmail\.com/);
  assert.match(provision, /ZONE_ACCOUNT.*ACCOUNT_ID/);
  assert.ok(provision.includes('blueski.top'));
  assert.match(provision, /ZONE_TYPE.*full/);
  assert.doesNotMatch(provision, /ZONE_STATUS.*== "active"/);
  assert.match(deploy, /momanyitrendy@gmail\.com/);
  assert.match(deploy, /CLOUDFLARE_API_TOKEN.*secrets\.CLOUDFLARE_API_TOKEN/);
});

test("provisioning creates a fresh database and never reuses an existing one", () => {
  assert.match(provision, /DB_NAME="blueski-core"/);
  assert.match(provision, /POST "\$API\/accounts\/\$CLOUDFLARE_ACCOUNT_ID\/d1\/database"/);
  assert.match(provision, /is non-empty but its dedicated greenfield ownership marker cannot be proven/);
  assert.match(provision, /blueski-greenfield-v1/);
  assert.match(provision, /TABLE_COUNT.*table_count/);
  assert.ok(provision.includes("_cf_KV"), "Cloudflare internal D1 metadata must be excluded from the greenfield emptiness check");
  assert.ok(provision.includes("workflow_dispatch"), "the dedicated provisioning workflow must support manual recovery");
  assert.match(provision, /TABLE_COUNT.*!= "0"/);
  assert.match(provision, /worker\/schema\.sql/);
  assert.match(provision, /npm run db:init/);
  assert.match(provision, /20261224_bounded_comment_reply_depth\.sql/);
  assert.match(provision, /20261222_dynamic_legal_documents\.sql/);
  assert.doesNotMatch(provision, /flixnet-social/);
  assert.doesNotMatch(provision, /d1 migrations apply/);
});

test("new database verification proves no member or credential records were imported", () => {
  assert.match(provision, /users == 0/);
  assert.match(provision, /sessions == 0/);
  assert.match(provision, /oauth_credentials == 0/);
  assert.match(provision, /legal_documents == 3/);
});

test("production runtime and schema audit target only the dedicated Blueski database", () => {
  assert.match(wrangler, /database_name = "blueski-core"/);
  assert.match(wrangler, /database_id = "[a-f0-9-]{36}"/);
  assert.doesNotMatch(wrangler, /REPLACE-WITH-D1-DATABASE-ID/);
  assert.doesNotMatch(wrangler, /flixnet-social/);
  const productionD1 = wrangler.match(/\\[\\[d1_databases\\]\\][\\s\\S]*?database_id = "([a-f0-9-]{36})"/)?.[1];
  const previewD1 = wrangler.match(/\\[\\[previews\\.d1_databases\\]\\][\\s\\S]*?database_id = "([a-f0-9-]{36})"/)?.[1];
  assert.ok(previewD1, "Cloudflare Worker Previews must have a dedicated D1 binding");
  assert.notEqual(previewD1, productionD1, "Worker Previews must never share the production D1 database");
  assert.match(wrangler, /\\[previews\\.vars\\]/);
  assert.match(wrangler, /namespace_id = "73011"/);
  assert.match(wrangler, /namespace_id = "73012"/);
  assert.match(wrangler, /namespace_id = "73013"/);
  assert.doesNotMatch(wrangler, /preview[^\\n]*blueski\\.top/);
  assert.match(deploy, /database_name.*blueski-core/);
  assert.match(deploy, /select\(\.name=="blueski-core"\)/);
  assert.match(audit, /d1 execute blueski-core/);
  assert.doesNotMatch(audit, /flixnet-social/);
  assert.match(packageJson.scripts["db:create"], /blueski-core/);
  assert.match(packageJson.scripts["db:init"], /blueski-core/);
});

test("greenfield regression test is part of the Pages CI build gate", () => {
  assert.equal(packageJson.scripts["test:greenfield-provisioning"], "node --test tool/test_greenfield_provisioning_contract.mjs");
  const pages = read("../.github/workflows/deploy.yml");
  assert.match(pages, /npm run test:greenfield-provisioning/);
});
