import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bridge = readFileSync("docs/BLOGGER_MEDIA_BRIDGE.md", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");

function draftSyncRoute() {
  const start = worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end = worker.indexOf('\n  if(p==="/api/media/batch"&&r.method==="POST"){', start + 1);
  assert.ok(start >= 0, "draft-sync route must exist");
  assert.ok(end > start, "draft-sync route must have a bounded body");
  return worker.slice(start, end);
}

test("Blogger-native media policy defers adult-content policy to Blogger", () => {
  assert.match(bridge, /must not replace that policy with a stricter, home-grown classifier/i);
  assert.match(bridge, /must not automatically reject such media solely because a classifier or keyword heuristic/i);
  assert.match(bridge, /adult-content setting is a blog-level setting/i);
  assert.match(bridge, /does not expose a documented adult-content setting/i);
});

test("Blogger-native draft sync is a post-upload importer, not a pre-upload scanner", () => {
  const route = draftSyncRoute();
  assert.match(route, /discoverBloggerDraftMedia\(post\.content,post\.images\)/);
  assert.match(route, /verifyBloggerMediaReference\(mediaUrl,"image"/);
  assert.match(route, /verifyBloggerMediaReference\(mediaUrl,"video"/);
  assert.match(route, /binaryCopied:false/);
  assert.doesNotMatch(route, /sexual-content|nudityClassifier|adultContentClassifier|scanForNudity/i);
});

test("technical media validation remains separate from content classification", () => {
  assert.match(bridge, /does \*\*not\*\* perform visual sexual-content detection, age estimation, consent verification, or automated CSAM detection/i);
  assert.ok(bridge.includes("Existing Blogger drafts, published posts and scheduled posts can also be imported through the explicit draft-sync workflow, subject to connected-blog ownership checks."));
  assert.match(bridge, /Never use real non-consensual intimate imagery or sexual content involving minors as test fixtures/i);
});

const policyPage = readFileSync("worker/migrations/20261222_dynamic_legal_documents.sql", "utf8");
const policyShell = readFileSync("public/blogger-media-policy/index.html", "utf8");

test("public Blogger policy page respects account ownership and Blogger enforcement boundaries", () => {
  assert.match(policyShell, /data-policy-slug="blogger-media-policy"/);
  assert.match(policyShell, /policy-viewer\.js/);
  assert.doesNotMatch(policyShell, /does not crawl every Blogger account|Non-consensual intimate imagery|Child sexual abuse and exploitation/);
  assert.match(policyPage, /does not crawl every Blogger account/i);
  assert.match(policyPage, /not.*bulk deletion/i);
  assert.match(policyPage, /blog-level setting/i);
  assert.match(policyPage, /Non-consensual intimate imagery/i);
  assert.match(policyPage, /Child sexual abuse and exploitation/i);
  assert.match(policyPage, /does not claim that draft synchronization performs visual nudity detection/i);
  assert.match(policyPage, /report-abuse process/i);
  assert.match(policyPage, /draft-sync operation happens after the upload/i);
  assert.match(policyPage, /content-policy/);
});
