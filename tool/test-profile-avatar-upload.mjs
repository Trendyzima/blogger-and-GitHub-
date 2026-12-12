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
  ]) assert.ok(component.includes(value), "missing " + value);
  assert.match(component, /prepareBloggerMediaUpload\\(\\{apiBase,blogId,file/);
  assert.match(component, /verifyBloggerMediaUpload\\(apiBase,pending/);
  assert.doesNotMatch(component, /fetch\\s*\\(/);
  assert.doesNotMatch(component, /body:\\s*file\\b/);
});

test("profile avatar can only select a verified, owned Blogger image", () => {
  for (const value of [
    "/api/media/draft-sync",
    "/api/media/upload-status?key=",
    "/api/media?blogId=",
    'statusData.uploadStatus !== "verified"',
    "item.blog_id === pending.blogId",
    'item.mime_type.startsWith(pending.mediaType + "/")',
    "/^https:\\/\\//i.test(item.media_url)",
  ]) assert.ok(orchestrator.includes(value), "missing verification guard: " + value);
  assert.match(component, /const asset=await verifyBloggerMediaUpload[\\s\\S]*?onSelect\\(asset\\.media_url\\)/);
  assert.doesNotMatch(component, /onSelect\\(previewUrl\\)/);
});
