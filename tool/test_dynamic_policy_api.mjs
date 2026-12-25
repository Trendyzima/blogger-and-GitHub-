import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("public legal document API is GET-only, allow-listed and read-only", () => {
  const worker = read("../worker/index.ts");
  const start = worker.indexOf('if((p==="/api/legal-documents/privacy"||p==="/api/legal-documents/terms"||p==="/api/legal-documents/blogger-media-policy")&&r.method==="GET"){');
  assert.notEqual(start, -1, "Main Worker legal document route exists");
  const end = worker.indexOf('if(p==="/auth/google/mobile/start"', start);
  assert.ok(end > start, "legal document route precedes the normal API handlers");
  const route = worker.slice(start, end);
  assert.match(route, /\["privacy","terms","blogger-media-policy"\]/);
  assert.match(route, /SELECT slug,title,effective_date,version,content_html,updated_at FROM legal_documents WHERE slug=\? AND published=1/);
  assert.match(route, /If-None-Match/);
  assert.match(route, /status:304/);
  assert.match(route, /max-age=300, stale-while-revalidate=3600/);
  assert.doesNotMatch(route, /current\(r,e\)|INSERT INTO|UPDATE legal_documents|DELETE FROM/);
});

test("legal document migration preserves three reviewed policy bodies without overwriting published revisions", () => {
  const migration = read("../worker/migrations/20261222_dynamic_legal_documents.sql");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS legal_documents/);
  assert.equal((migration.match(/INSERT INTO legal_documents/g) || []).length, 3);
  for (const slug of ["privacy", "terms", "blogger-media-policy"]) {
    assert.ok(migration.includes("'" + slug + "'"), "missing policy seed: " + slug);
  }
  assert.match(migration, /Information we collect/);
  assert.match(migration, /Eligibility and your account/);
  assert.match(migration, /Blogger is the policy and hosting authority/);
  assert.match(migration, /ON CONFLICT\(slug\) DO NOTHING/);
  assert.doesNotMatch(migration, /ON CONFLICT\(slug\) DO UPDATE/);
});

test("fresh D1 installations include the legal document table", () => {
  const schema = read("../worker/schema.sql");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS legal_documents/);
  assert.match(schema, /CHECK\(published IN \(0,1\)\)/);
});


test("legal document D1 migration can be audited and applied without running bulk migrations", () => {
  const workflow = read("../.github/workflows/deploy-worker.yml");
  assert.match(workflow, /apply_legal_documents_migration/);
  assert.match(workflow, /Inspect legal-document D1 migration state \(read-only\)/);
  assert.match(workflow, /d1 migrations list flixnet-social --remote/);
  assert.match(workflow, /SELECT slug,version,published,updated_at FROM legal_documents ORDER BY slug/);
  assert.match(workflow, /inputs\.apply_legal_documents_migration/);
  assert.match(workflow, /Existing published rows are preserved with ON CONFLICT DO NOTHING/);
  assert.match(workflow, /Require all three published legal documents/);
});

test("manual Worker release workflow contains each D1 and deployment stage exactly once", () => {
  const workflow = read("../.github/workflows/deploy-worker.yml");
  const stepNames = [...workflow.matchAll(/^      - name: (.+)$/gm)].map(match => match[1]);
  assert.equal(new Set(stepNames).size, stepNames.length, "Worker deployment workflow must not repeat D1, deploy or verification steps");
  assert.equal(stepNames.filter(name => name === "Verify required D1 social tables").length, 1);
  assert.equal(stepNames.filter(name => name === "Deploy Cloudflare Worker").length, 1);
  assert.equal(stepNames.filter(name => name === "Verify Worker custom domain is attached and enabled").length, 1);
  assert.equal(stepNames.filter(name => name === "Verify all three published legal-document API responses and versions").length, 1);
});

test("production D1 schema audit is strictly read-only and covers critical runtime contracts", () => {
  const audit = read("../tool/audit-production-d1.sh");
  for (const contract of [
    "users account identity",
    "cookie session storage",
    "permanent Testagram handles",
    "unified member profile view",
    "native mobile sessions",
    "mobile Blogger OAuth transactions",
    "published policy document records",
    "local comment reply hierarchy",
    "connected member-owned Blogger blogs",
    "encrypted Blogger OAuth credentials",
    "Blogger post ownership map",
    "Blogger video sync lease and retry state",
    "Blogger public feed schema",
    "temporary VPS video-ingest state"
  ]) {
    assert.ok(audit.includes(contract), "missing production D1 audit contract: " + contract);
  }
  assert.match(audit, /SELECT type,name,tbl_name FROM sqlite_master/);
  assert.doesNotMatch(audit, /\\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\\b/i);
  assert.match(audit, /d1_schema_audit_complete=true/);
});

test("Cloudflare D1 UUID validation uses canonical hyphenated IDs without weakening zone/account IDs", () => {
  const deploy = read("../.github/workflows/deploy-worker.yml");
  const audit = read("../.github/workflows/audit-production-d1.yml");
  const uuid = "[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}";
  assert.ok(deploy.includes('r"' + uuid + '"'), "Worker config must validate canonical D1 UUIDs");
  assert.ok(deploy.includes("^" + uuid + "$"), "deployment must accept the existing D1 UUID");
  assert.ok(audit.includes("^" + uuid + "$"), "read-only audit must accept the existing D1 UUID");
  assert.ok(deploy.includes("[a-fA-F0-9]{32}"), "Cloudflare zone/account IDs must retain their 32-hex validation");
  assert.ok(audit.includes("[a-fA-F0-9]{32}"), "audit zone/account IDs must retain their 32-hex validation");
});

test("Pages release gate rejects stale Worker code and fails fast on deterministic policy 404s", () => {
  const pagesWorkflow = read("../.github/workflows/deploy.yml");
  const worker = read("../worker/index.ts");
  assert.match(worker, /TESTAGRAM_BUILD_SHA\?:string/);
  assert.match(worker, /TESTAGRAM_WORKER_SOURCE_FINGERPRINT\?:string/);
  assert.match(worker, /__testagram\/version/);
  assert.match(worker, /sourceFingerprint:e\.TESTAGRAM_WORKER_SOURCE_FINGERPRINT/);
  assert.match(pagesWorkflow, /Checkout source for Worker fingerprint comparison/);
  assert.match(pagesWorkflow, /EXPECTED_WORKER_SOURCE_FINGERPRINT/);
  assert.match(pagesWorkflow, /BLOCK: live Worker is stale or lacks immutable release identity/);
  assert.match(pagesWorkflow, /if \[\[ "\$POLICY_STATUS" == "404" \]\]; then/);
  assert.match(pagesWorkflow, /BLOCK: current Worker is running, but D1 has no published/);
  assert.match(pagesWorkflow, /Run the isolated legal-document D1 audit\/repair/);
});
