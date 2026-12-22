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
test("approved legal-document release is isolated, preserves existing rows and verifies exact public versions", () => {
  const workerWorkflow = read("../.github/workflows/deploy-worker.yml");
  const pagesWorkflow = read("../.github/workflows/deploy.yml");
  assert.match(workerWorkflow, /apply_dynamic_legal_documents:/);
  assert.match(workerWorkflow, /Inspect existing D1 legal-document state before the approved migration/);
  assert.match(workerWorkflow, /20261222_dynamic_legal_documents\.sql/);
  assert.match(workerWorkflow, /inputs\.apply_dynamic_legal_documents/);
  assert.match(workerWorkflow, /version='2026-12-22\.1' AND published=1/);
  assert.match(workerWorkflow, /api\.blueski\.top\/api\/legal-documents\/\$slug/);
  assert.match(pagesWorkflow, /\.version == "2026-12-22\.1"/);
  for (const slug of slugs) {
    const path = slug === "blogger-media-policy" ? 'path="/blogger-media-policy/"' : 'path="/' + slug + '/"';
    assert.ok(pagesWorkflow.includes(path));
  }
});
