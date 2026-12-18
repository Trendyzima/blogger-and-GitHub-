import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");

test("Worker deployment preserves existing Cloudflare secrets by default", () => {
  assert.match(workflow, /sync_worker_secrets:[\s\S]*?default:\s*false/);
  assert.match(workflow, /Validate and stage approved Worker secrets[\s\S]*?if:\s*\$\{\{\s*!inputs\.audit_only\s*&&\s*inputs\.sync_worker_secrets\s*\}\}/);
  assert.match(workflow, /if \[\[ "\$\{\{ inputs\.sync_worker_secrets \}\}" == "true" \]\]; then[\s\S]*?wrangler deploy --secrets-file[\s\S]*?else[\s\S]*?wrangler deploy "\$\{BLOGGER_BLOG_ID_ARGS\[@\]\}"/);
  assert.match(workflow, /Code-only Worker release: no secrets file supplied; all existing Cloudflare Worker secrets are preserved/);
  assert.match(workflow, /BLOGGER_BLOG_ID_ARGS=\(\)/, "the platform editorial Blogger destination must remain optional");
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

test("automatic Worker release waits only for quality workflows guaranteed on every main push", () => {
  const start = workflow.indexOf("Wait for same-commit release quality gates");
  const end = workflow.indexOf("Reject unsafe audit-only D1 mutation combination", start);
  assert.ok(start >= 0 && end > start, "main release gate must be present");
  const gate = workflow.slice(start, end);
  for (const required of ["Testagram CI", "Testagram Automation Tests", "Testagram distributed service network"]) {
    assert.ok(gate.includes('"' + required + '"'), required + " must gate production releases");
  }
  assert.doesNotMatch(gate, /Main mobile OAuth contract/, "path-filtered mobile workflow must not block commits where it is intentionally skipped; its contract remains covered by Testagram CI");
});

test("Worker deployment runs only for runtime, dependency or deployment-configuration changes", () => {
  assert.ok(workflow.includes('      - "worker/**"'));
  assert.ok(workflow.includes('      - "wrangler.toml"'));
  assert.ok(workflow.includes('      - "package.json"'));
  assert.ok(workflow.includes('      - "package-lock.json"'));
  assert.ok(workflow.includes('      - ".github/workflows/deploy-worker.yml"'));
});

test("preserve the legacy public handle origin until a coordinated WebFinger handoff", () => {
  assert.match(wrangler, /PUBLIC_HANDLE_ORIGIN\\s*=\\s*"https:\\/\\/testagram\\.site"/);
});
