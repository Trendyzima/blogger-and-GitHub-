import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discoverBloggerDraftMedia } from "../worker/blogger-media-bridge.ts";

const worker = readFileSync("worker/index.ts", "utf8");
const ui = readFileSync("src/main.tsx", "utf8");
const styles = readFileSync("src/quality-polish.css", "utf8");

test("discovers Blogger native video player embeds from a saved Blogger draft", () => {
  const result = discoverBloggerDraftMedia('<iframe width="320" height="266" src="https://www.blogger.com/video.g?token=abcdef1234567890" allowfullscreen=""></iframe>');
  assert.deepEqual(result.nativeVideoEmbedUrls, ["https://www.blogger.com/video.g?token=abcdef1234567890"]);
  assert.deepEqual(result.directVideoUrls, []);
  assert.deepEqual(result.imageUrls, []);
});

test("discovers direct Blogger-hosted video URLs from video/source tags", () => {
  const result = discoverBloggerDraftMedia('<video><source src="https://blogger.googleusercontent.com/video/a/clip.mp4" type="video/mp4"></video>');
  assert.deepEqual(result.directVideoUrls, ["https://blogger.googleusercontent.com/video/a/clip.mp4"]);
});

test("rejects untrusted, credentialed, non-HTTPS and non-native iframe embeds", () => {
  const result = discoverBloggerDraftMedia([
    '<iframe src="https://evil.example/video.g?token=abcdef1234567890"></iframe>',
    '<iframe src="https://www.blogger.com.evil.example/video.g?token=abcdef1234567890"></iframe>',
    '<iframe src="http://www.blogger.com/video.g?token=abcdef1234567890"></iframe>',
    '<iframe src="https://user:pass@www.blogger.com/video.g?token=abcdef1234567890"></iframe>',
    '<iframe src="https://www.blogger.com/other?token=abcdef1234567890"></iframe>',
    '<iframe src="https://www.blogger.com/video.g?token=x"></iframe>',
    '<video src="https://evil.example/video.mp4"></video>',
  ].join(""));
  assert.deepEqual(result, { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [] });
});

test("bounds draft parsing and deduplicates references", () => {
  assert.deepEqual(discoverBloggerDraftMedia("x".repeat(1_000_001)), { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [] });
  const result = discoverBloggerDraftMedia(Array(10).fill('<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890"></iframe>').join(""));
  assert.equal(result.nativeVideoEmbedUrls.length, 1);
});

test("sync endpoint authenticates the account, checks blog ownership and verifies discovered images", () => {
  assert.ok(worker.includes('if(p==="/api/media/draft-sync"&&r.method==="POST"){'));
  assert.ok(worker.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(worker.includes("encodeURIComponent(blogId)") && worker.includes("encodeURIComponent(postId)"));
  assert.ok(worker.includes("binaryCopied:false"));
  assert.ok(worker.includes('verifyBloggerMediaReference(mediaUrl,"image","auto",null)'));
  assert.ok(worker.includes("registeredImages"));
  assert.ok(worker.includes("nativeVideoEmbedUrls"));
  assert.ok(worker.includes("BLOGGER_NATIVE_VIDEO_MIME"));
  assert.ok(worker.includes("verificationMode:nativeVideoUrl?\"blogger-native-video-embed\""));
});

test("composer uploads local media directly to Blogger without requiring the Blogger editor", () => {
  assert.ok(ui.includes("uploadLocalMediaToBlogger"));
  assert.ok(ui.includes("/api/media/upload"));
  assert.ok(ui.includes("const stableUploadIdentity=async"));
  assert.ok(ui.includes("setRequestHeader(\"idempotency-key\",uploadKey)"));
  assert.ok(ui.includes("xhr.upload.onprogress"));
  assert.ok(ui.includes("nativeBloggerVideo"));
  assert.ok(ui.includes("setPublishAfterUpload(true)"));
  assert.ok(ui.includes("Upload & publish to Testagram"));
  assert.ok(ui.includes("upload, verify, attach and publish it in one flow"));
  assert.ok(ui.includes("/api/media/upload-status?fingerprint="));
  assert.ok(ui.includes("reconcileUpload(uploadIdentity.fingerprint).catch(()=>null)"));
  assert.ok(ui.includes("Upload ") && ui.includes(" to Blogger"));
  assert.ok(!ui.includes("Continue in Blogger's video editor"));
  assert.ok(!ui.includes("The video file is not transferred by Testagram"));
});

test("discovers only HTTPS Blogger-hosted image references from saved drafts", () => {
  const result = discoverBloggerDraftMedia([
    '<img src="https://blogger.googleusercontent.com/img/b/R29v/photo.jpg"/>',
    '<img src="https://1.bp.blogspot.com/photo.png"/>',
    '<img src="https://evil.example/photo.jpg"/>',
    '<img src="http://blogger.googleusercontent.com/photo.jpg"/>',
  ].join(""));
  assert.deepEqual(result.imageUrls, [
    "https://blogger.googleusercontent.com/img/b/R29v/photo.jpg",
    "https://1.bp.blogspot.com/photo.png",
  ]);
});
