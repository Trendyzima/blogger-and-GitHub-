import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/ProfileAvatarUpload.tsx", import.meta.url), "utf8");
const orchestrator = readFileSync(new URL("../src/media-upload-orchestrator.ts", import.meta.url), "utf8");

test("profile avatar delegates to the shared Blogger media orchestrator", () => {
  for (const value of [
    "prepareBloggerMediaUpload",
    "verifyBloggerMediaUpload",
    "IMAGE_TYPES",
    "MAX_IMAGE_BYTES",
    "onSelect(asset.media_url)",
    "URL.createObjectURL(file)",
    "URL.revokeObjectURL(url)",
    "prepareBloggerMediaUpload({apiBase,blogId,file",
    "verifyBloggerMediaUpload(apiBase,pending",
  ]) assert.ok(component.includes(value), "missing " + value);
  assert.ok(!component.includes("fetch("), "the component must use the shared orchestrator");
  assert.ok(!component.includes("body:file"), "the component must not send local file bytes directly");
});

test("profile avatar can only select a verified, owned Blogger image", () => {
  for (const value of [
    "/api/media/draft-sync",
    "/api/media/upload-status?key=",
    "/api/media?blogId=",
    'statusData.uploadStatus !== "verified"',
    "item.blog_id === pending.blogId",
    'item.mime_type.startsWith(pending.mediaType + "/")',
    "https:",
  ]) assert.ok(orchestrator.includes(value), "missing verification guard: " + value);
  assert.ok(component.indexOf("const asset=await verifyBloggerMediaUpload") < component.indexOf("onSelect(asset.media_url)"));
  assert.ok(!component.includes("onSelect(previewUrl)"));
});

assert.ok(component.includes('deliveryMode==="mail2blogger"'));
assert.ok(component.includes("Post using email"));
assert.ok(component.includes("Blogger-hosted image"));
assert.ok(component.includes("pendingFailed"));
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
assert.ok(worker.includes("resolveOwnedProfileImage=async(assetId?:string,legacyUrl?:string,previousUrl?:string)"));
assert.ok(worker.includes("resolveOwnedBloggerImageAsset(e.DB,me.id,assetId,legacyUrl)"));
assert.ok(worker.includes("Choose a profile cover from your own verified Blogger media library"));
assert.ok(app.includes("profile-cover-picker"));
assert.ok(app.includes("The server verifies ownership before saving your cover."));

