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
  assert.deepEqual(result, {imageUrls:[],directVideoUrls:[],nativeVideoEmbedUrls:[]});
});

test("bounds draft parsing and deduplicates references", () => {
  assert.deepEqual(discoverBloggerDraftMedia("x".repeat(1_000_001)), {directVideoUrls:[],nativeVideoEmbedUrls:[]});
  const result = discoverBloggerDraftMedia(Array(10).fill('<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890"></iframe>').join(""));
  assert.equal(result.nativeVideoEmbedUrls.length, 1);
});

test("sync endpoint authenticates the account and checks ownership of the connected Blogger blog", () => {
  assert.match(worker, /p==="\/api\/media\/draft-sync"&&r\.method==="POST"/);
  assert.match(worker, /connected_blogs WHERE blog_id=\? AND user_id=\?/);
  assert.match(worker, /blogs\/"\+encodeURIComponent\(blogId\)\+"\/posts\/"\+encodeURIComponent\(postId\)/);
  assert.match(worker, /binaryCopied:false/);\n  assert.match(worker, /verifyBloggerMediaReference\\(mediaUrl,\\"image\\",\\"auto\\",null\\)/);\n  assert.match(worker, /registeredImages/);
});

test("composer offers draft handoff, official editor opening and post-save synchronization", () => {
  assert.match(ui, /Create draft & open Blogger/);
  assert.match(ui, /https:\/\/www\.blogger\.com\/blog\/post\/edit\//);
  assert.match(ui, /Sync saved Blogger draft/);
  assert.match(ui, /\/api\/media\/draft-sync/);
  assert.match(ui, /The video file is not transferred by Testagram/);\n  assert.match(ui, /uploadLocalMediaToBlogger/);\n  assert.match(ui, /\\/api\\/media\\/upload/);
  assert.match(styles, /\.blogger-media-handoff/);
});

\ntest("discovers only HTTPS Blogger-hosted image references from saved drafts", () => {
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
