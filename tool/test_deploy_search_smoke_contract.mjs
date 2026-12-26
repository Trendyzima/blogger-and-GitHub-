import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const deploy = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const pagesDeploy = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");

test("production search smoke test matches the Worker response contract", () => {
  const routeStart = worker.indexOf('if(p==="/api/search"&&r.method==="GET"){');
  assert.notEqual(routeStart, -1, "Worker unified search GET handler must exist");
  const routeEnd = worker.indexOf('if(p==="/api/profile/links"', routeStart);
  assert.ok(routeEnd > routeStart, "search handler boundary must be discoverable");
  const route = worker.slice(routeStart, routeEnd);
  const responses = [...route.matchAll(/return json\(\{query:raw,([\s\S]*?)\}\);/g)];
  const response = responses.at(-1);
  assert.ok(response, "search handler must return a structured response");
  const expectedKeys = ["people", "posts", "federatedPosts", "communities", "questions", "answers", "pages", "media", "hashtags"];
  for (const key of expectedKeys) {
    assert.match(response[1], new RegExp("\\b" + key + ":"), "Worker search response must include " + key);
  }
  const smoke = deploy.match(/for \(const key of \[([^\]]+)\]\) if \(!Array\.isArray\(searchData\[key\]\)\)/);
  assert.ok(smoke, "deployment smoke test must validate search result groups");
  const smokeKeys = [...smoke[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(smokeKeys, expectedKeys, "deployment smoke test must validate exactly the search response groups");
  assert.match(deploy, /const webfinger = await request\(.*webfingerProbe \+ "@blueski\.top"/);
  assert.match(deploy, /const publicWebfinger = await fetch\(origin .*webfingerProbe \+ "@blueski\.top"/);
  assert.match(deploy, /publicWebfingerData\.error !== "Federated account not found"/);
  assert.match(deploy, /publicWebfingerType !== "application\/jrd\+json"/);
  assert.match(deploy, /apiNodeInfoDiscovery = await request\("\/\.well-known\/nodeinfo"\)/);
  assert.match(deploy, /nodeInfo = await request\("\/nodeinfo\/2\.0"\)/);
  assert.match(deploy, /nodeInfoDocumentData\.protocols/);
  assert.match(deploy, /nodeInfoDocumentData\.openRegistrations !== true/);
});


test("code-only Worker releases do not rerun D1 migrations or recreate the production database", () => {
  assert.match(deploy, /apply_d1_migrations:[\s\S]*?default: false/);
  assert.match(deploy, /^on:\s*\n\s+workflow_dispatch:/m);
  const migrationSteps = [
    "Upgrade D1 for recursive social comment replies",
    "Apply social reply media and reaction schema migration",
    "Apply D1 schema",
    "Apply encrypted Mail2Blogger credential and address tables",
    "Upgrade public video discovery schema when needed",
    "Apply universal Testagram identity migration",
    "Apply permanent Testagram handle migration",
    "Apply Google sign-in and Blogger onboarding migration",
    "Apply Testagram encrypted media device registry",
    "Apply Blogger media upload idempotency ledger",
    "Apply Blogger media upload reconciliation metadata",
    "Ensure Blogger upload marker uniqueness",
    "Apply Blogger media cross-key deduplication guard",
    "Apply Mail2Blogger media upload reconciliation columns",
    "Apply Fediverse media import lifecycle schema",
    "Apply Blogger media source synchronization ledger",
    "Enforce Testagram account ownership boundaries",
    "Close remaining Testagram tenant ownership boundaries",
    "Apply social action-count indexes",
    "Apply feed engagement cache-version table"
  ];
  for (const name of migrationSteps) {
    const escaped = name.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    const start = deploy.indexOf("- name: " + name);
    const end = deploy.indexOf("\n      - name:", start);
    const step = deploy.slice(start, end < 0 ? undefined : end);
    assert.ok(step.includes("github.event_name == 'workflow_dispatch' && inputs.apply_d1_migrations && !inputs.audit_only"), name + " must require an explicit non-audit manual migration dispatch");
  }
  assert.match(deploy, /refusing to reuse or create a database during a release/);
  assert.doesNotMatch(deploy, /CREATED=\$\(curl -sS -X POST/);
  assert.match(deploy, /audit_only:[\s\S]*?default: false/);
  assert.match(deploy, /if: \$\{\{ inputs\.audit_only \}\}/);
  assert.match(deploy, /- name: Verify callback token exchange accepts the OAuth client\n\s+if: \$\{\{ inputs\.deploy_worker && steps\.config_validation\.outputs\.oauth_client_valid == 'true' \}\}/, "callback verification must preserve both safety conditions in one valid step guard");
  for (const name of ["Deploy Cloudflare Worker", "Verify native publishing capability is deployed", "Verify Worker health and OAuth start redirect", "Smoke test public and protected API boundaries", "Verify shared creator-owned public posts no-store behavior"]) {
    const escaped = name.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
    const start = deploy.indexOf("- name: " + name);
    const end = deploy.indexOf("\n      - name:", start);
    const step = deploy.slice(start, end < 0 ? undefined : end);
    assert.ok(step.includes("github.event_name == 'workflow_dispatch' && inputs.deploy_worker"), name + " must require an explicit manual Worker deployment dispatch");
  }
  let currentStep = "";
  const stepIfCounts = new Map();
  for (const line of deploy.split("\n")) {
    if (/^      - (?:name|uses|run):/.test(line)) {
      currentStep = line.trim();
      stepIfCounts.set(currentStep, 0);
    }
    if (/^        if:/.test(line)) {
      const count = (stepIfCounts.get(currentStep) || 0) + 1;
      stepIfCounts.set(currentStep, count);
      assert.ok(count === 1, currentStep + " must not define duplicate step-level if keys");
    }
  }
});


test("production Blogger inventory separates raw index rows from ownership-eligible feed rows", () => {
  assert.match(deploy, /eligible_indexed_blogger_posts/);
  assert.match(deploy, /COALESCE\(c\.is_private,0\)=0/);
  assert.match(deploy, /indexed_blogger_posts_without_writable_blog/);
  assert.match(deploy, /indexed_posts_with_owner_mapping_mismatch/);
  assert.match(deploy, /accounts_with_oauth_no_writable_blogs/);
  assert.match(deploy, /linked_blogger_accounts_different_from_testagram_signin/);
  assert.doesNotMatch(deploy, /subject_mismatches/);
});


test("public feed smoke test reads Blogger openSearch total using a literal JSON key", () => {
  assert.match(deploy, /\.feed\["openSearch\$totalResults"\]\["\$t"\]/);
  assert.doesNotMatch(deploy, /\.feed\["openSearch\$totalResults"\]\.\$t/);
});


test("Pages waits for a Worker deploy only when that same commit requested one", () => {
  const requiredGate = pagesDeploy.match(/required_workflows=\(([\s\S]*?)\)/);
  assert.ok(requiredGate, "Pages release gate must declare same-commit quality workflows");
  assert.match(requiredGate[1], /Testagram CI/);
  assert.match(requiredGate[1], /Testagram Automation Tests/);
  assert.match(requiredGate[1], /Testagram distributed service network/);
  assert.doesNotMatch(requiredGate[1], /Deploy Testagram API/);
  assert.doesNotMatch(pagesDeploy, /worker_deploy_required|WORKER_DEPLOY_REQUIRED|Detect Worker release scope/,
    "Pages must not wait for a Worker deployment that requires separate operator approval");
  assert.doesNotMatch(pagesDeploy, /worker_state|Deploy Testagram API/,
    "Pages must validate the live Worker, not a push-triggered Worker run");
  assert.match(pagesDeploy, /api\.blueski\.top\/health/);
  assert.match(pagesDeploy, /api\.blueski\.top\/api\/public\/posts/);
  assert.match(pagesDeploy, /PUBLIC_FEED_CACHE/);
  assert.match(pagesDeploy, /PUBLIC_FEED_MARKER/);
  assert.match(pagesDeploy, /PUBLIC_FEED_ORIGIN/);
  assert.match(pagesDeploy, /no-store/);
  assert.match(pagesDeploy, /BYPASS/);
  assert.match(pagesDeploy, /needs:\s*\[release-gate\]/);
  assert.doesNotMatch(pagesDeploy, /needs:\s*\[deploy\]|needs\.deploy/);
});


test("read-only production D1 audit covers every unified public-feed query dependency", () => {
  const audit = readFileSync(new URL("../tool/audit-production-d1.sh", import.meta.url), "utf8");
  for (const label of [
    "unified public feed Blogger projection",
    "unified public feed native-post projection",
    "unified public feed YouTube projection",
    "unified public feed account and privacy joins",
    "unified public feed connected-blog ownership join",
    "unified public feed member profile view",
    "unified public feed profile branding join",
    "dynamic legal document publication rows",
    "legal-document published rows"
  ]) {
    assert.ok(audit.includes(label), "read-only D1 audit must include " + label);
  }
  assert.match(audit, /SELECT post_key,title,content_html,labels_json,published_at,source_updated_at,owner_id,blog_id FROM blogger_public_posts LIMIT 0/);
  assert.match(audit, /SELECT post_key,title,content_html,labels_json,published_at,updated_at,owner_id,status FROM testagram_native_posts LIMIT 0/);
  assert.match(audit, /SELECT canonical_url,title,published_at,metadata_refreshed_at,owner_id,video_id,thumbnail_url,excluded_at,privacy_status,embeddable,is_testagram_upload FROM youtube_public_videos LIMIT 0/);
  assert.match(audit, /version=\'2026-12-22.1\'/);
  assert.match(audit, /\.total == 3 and \.approved == 3/);
});
