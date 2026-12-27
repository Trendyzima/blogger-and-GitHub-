import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const slugs = ["privacy", "terms", "blogger-media-policy"];

test("public policy URLs are dynamic shells with no embedded policy copy", () => {
  for (const slug of slugs) {
    const path = slug === "blogger-media-policy"
      ? "../public/blogger-media-policy/index.html"
      : `../public/${slug}/index.html`;
    const html = read(path);
    assert.match(html, new RegExp(`data-policy-slug="${slug}"`));
    assert.match(html, /policy-viewer\.js/);
    assert.match(html, /policy-viewer\.css/);
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /id="policy-content"/);
    assert.doesNotMatch(html, /<h1>Privacy Policy|<h1>Terms of Service|<h1>Blogger Media|Effective date:/, "Policy body text must be served by the API, not embedded in the HTML shell");
  }
});

test("policy viewer fetches the Main API and sanitizes content before rendering", () => {
  const viewer = read("../public/policy-viewer.js");
  assert.match(viewer, /https:\/\/api\.blueski\.top/);
  assert.match(viewer, /\/api\/legal-documents\//);
  assert.match(viewer, /new DOMParser\(\)/);
  assert.match(viewer, /allowedTags/);
  assert.match(viewer, /allowedClasses/);
  assert.match(viewer, /appendSafe/);
  assert.match(viewer, /Try again/);
  assert.match(viewer, /credentials: "omit"/);
  assert.doesNotMatch(viewer, /\.innerHTML\s*=|insertAdjacentHTML|eval\(/);
});

test("Worker exposes only published, allow-listed policy documents with validators", () => {
  const worker = read("../worker/index.ts");
  assert.match(worker, /\/api\/legal-documents\//);
  assert.match(worker, /\["privacy","terms","blogger-media-policy"\]/);
  assert.match(worker, /published=1/);
  assert.match(worker, /If-None-Match/);
  assert.match(worker, /stale-while-revalidate=3600/);
});

test("D1 migration and canonical schema include all versioned policy documents", () => {
  const migration = read("../worker/migrations/20261222_dynamic_legal_documents.sql");
  const schema = read("../worker/schema.sql");
  for (const slug of slugs) {
    assert.match(migration, new RegExp(`' ${slug} '`.replaceAll(" ", "")));
  }
  assert.match(migration, /Effective date:|Blogger Media & Content Policy|Terms of Service/);
  assert.match(migration, /ON CONFLICT\(slug\) DO NOTHING/);
  assert.doesNotMatch(migration, /ON CONFLICT\(slug\) DO UPDATE/, "re-running a deployment must not overwrite operator-published policy revisions");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS legal_documents/);
});


test("Pages release gate validates published policy versions and all three public dynamic policy URLs", () => {
  const workflow = read("../.github/workflows/deploy.yml");
  assert.match(workflow, /POLICY_VERSION=\$\(jq -r '\.version'/);
  assert.match(workflow, /POLICY_EFFECTIVE_DATE=\$\(jq -r '\.effectiveDate'/);
  for (const slug of ["privacy", "terms", "blogger-media-policy"]) {
    assert.ok(workflow.includes('URL="https://blueski.top/$POLICY/"'));
    assert.ok(workflow.includes('data-policy-slug='));
  }
  assert.match(workflow, /policy-viewer\.js/);
  assert.match(workflow, /timeout-minutes: 30/);
  assert.ok(workflow.includes("for attempt in $(seq 1 12); do"));
  assert.match(workflow, /Cache-Control: no-cache/);
  assert.match(workflow, /POLICY_READY/);
  assert.match(workflow, /sleep 10/);
});
test("Worker release inspects D1, applies the isolated non-overwriting migration and verifies all three live API versions", () => {
  const workerWorkflow = read("../.github/workflows/deploy-worker.yml");
  const pagesWorkflow = read("../.github/workflows/deploy.yml");
  assert.ok(workerWorkflow.includes("apply_legal_documents_migration:"));
  assert.ok(workerWorkflow.includes("Inspect legal-document D1 migration state (read-only)"));
  assert.ok(workerWorkflow.includes("Apply versioned dynamic legal documents migration"));
  assert.ok(workerWorkflow.includes("Require all three published legal documents at the approved version"));
  assert.ok(workerWorkflow.includes("version='2026-12-22.1' AND length(content_html)>0"));
  assert.ok(workerWorkflow.includes("Verify all three published legal-document API responses and versions"));
  assert.ok(workerWorkflow.includes("https://api.blueski.top/api/legal-documents/$slug"));
  assert.ok(pagesWorkflow.includes('.version == "2026-12-22.1"'));
});
