import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const app = read("src/main.tsx");
const picker = read("src/BloggerMediaPicker.tsx");
const orchestrator = read("src/media-upload-orchestrator.ts");
const worker = read("worker/index.ts");
const policy = read("docs/architecture/unified-media-upload-pipeline.md");
const avatar = read("src/ProfileAvatarUpload.tsx");
const marketplace = read("src/marketplace.tsx");
const dm = read("src/direct-messages.tsx");
const privateDm = read("tool/test_private_message_media_security.mjs");

test("public creator-media surfaces share the Blogger picker", () => {
  assert.ok(avatar.includes("<BloggerMediaPicker"));
  assert.ok(marketplace.includes("<BloggerMediaPicker"));
  for (const purpose of [
    'purpose="Threaded reply attachment"',
    'purpose="Threaded reply video"',
    'purpose="Page square logo"',
    'purpose="Page cover image"',
    'purpose="Profile cover image"',
    'purpose="Testagram post photos"',
    'purpose="Testagram post video"',
  ]) assert.ok(app.includes(purpose), purpose);
  assert.ok(picker.includes('from "./media-upload-orchestrator"'));
});

test("a Blogger video draft is never represented as a binary upload", () => {
  assert.ok(orchestrator.includes("Video handoff is metadata only"));
  assert.ok(picker.includes("No media bytes have been uploaded yet"));
  assert.ok(picker.includes("draft prepared · not uploaded"));
  assert.ok(worker.includes("binaryUploaded:false"));
  assert.ok(worker.includes("awaiting_blogger_editor_upload"));
  assert.match(worker, /if\(p==="\/api\/upload"&&r\.method==="POST"\)return json\(\{error:/);
  assert.ok(worker.includes("probeRequired:true"));
});

test("public publishing attaches only verified, creator-owned Blogger assets", () => {
  assert.ok(worker.includes("Every attached image or video must first be imported and verified"));
  assert.ok(worker.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(worker.includes("resolveCanonicalBloggerMediaDraft"));
  assert.ok(worker.includes("sourceMediaAssetId"));
  assert.ok(worker.includes("Blogger confirmed the canonical post"));
});

test("a single guided Blogger draft session reconciles photo carousels and mixed media", () => {
  assert.ok(worker.includes("at least one verified asset of its declared media kind"));
  assert.ok(worker.includes("candidates.urls.find(url=>sourceAssets.some"));
  assert.ok(worker.includes("registeredImages,registeredVideos"));
  assert.ok(worker.includes("mediaReferences.length>11"));
  assert.ok(!worker.includes("candidates.urls.length===1?candidates.urls[0]"));
});

test("private and public media destinations remain isolated", () => {
  assert.ok(worker.includes("Public Blogger media cannot be attached to private community discussions"));
  assert.ok(dm.includes("Direct messages"));
  assert.ok(privateDm.includes("direct-message"));
  assert.ok(policy.includes("Direct-message attachments | Private Testagram media service only"));
  assert.ok(policy.includes("Identity evidence | Dedicated private identity-evidence storage"));
  assert.ok(policy.includes("must never be used as private-message"));
});

test("media policy documents all current public surfaces and provider limits", () => {
  for (const phrase of [
    "Public post photos",
    "Public post video",
    "Profile avatar and cover",
    "Threaded public reply attachments",
    "Public Page logo and cover",
    "Marketplace product photos",
    "Media library",
    "Private community media",
    "Direct-message attachments",
    "Federated public imports",
    "YouTube video upload/playback",
    "Audio and arbitrary documents",
  ]) assert.ok(policy.includes(phrase), phrase);
  assert.ok(policy.includes("Blogger is the canonical binary host"));
  assert.ok(policy.includes("B2/R2"));
  assert.ok(policy.includes("Uploads, embeds and playback fallbacks are disabled"));
  assert.ok(policy.includes("optional external metadata is read-only"));
  assert.ok(policy.includes("D1 stores owner"));
});
