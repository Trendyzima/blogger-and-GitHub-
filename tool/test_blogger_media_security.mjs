import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseBloggerMediaUrl,
  extractBloggerNativeVideoStreamUrls,
  parseBloggerNativeVideoEmbedUrl,
  BLOGGER_NATIVE_VIDEO_MIME,
  bloggerMediaSignatureMatches,
  verifyBloggerMediaReference,
  verifyBloggerNativeVideoEmbed,
} from "../worker/blogger-media.ts";

const png = Uint8Array.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]);
const mp4 = Uint8Array.from([0,0,0,24,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d]);
const mockRange = (bytes, mime, total = bytes.length) => new Response(bytes, {
  status: 206,
  headers: { "content-type": mime, "content-range": `bytes 0-${bytes.length - 1}/${total}` },
});

test("Blogger media URL allow-list rejects spoofed, insecure and credentialed URLs", () => {
  for (const url of [
    "http://blogger.googleusercontent.com/image.png",
    "https://blogger.googleusercontent.com.evil.test/image.png",
    "https://evilblogger.googleusercontent.com/image.png",
    "https://user:pass@blogger.googleusercontent.com/image.png",
    "https://blogger.googleusercontent.com:444/image.png",
    "javascript:alert(1)",
  ]) assert.equal(parseBloggerMediaUrl(url), null, url);
  assert.ok(parseBloggerMediaUrl("https://blogger.googleusercontent.com/img/b/R29v/example.png"));
  assert.ok(parseBloggerMediaUrl("https://1.bp.blogspot.com/example.jpg"));
});

test("Blogger native video embed URLs are strictly validated and use a distinct media MIME", () => {
  assert.ok(parseBloggerNativeVideoEmbedUrl("https://www.blogger.com/video.g?token=abcdef1234567890"));
  assert.equal(parseBloggerNativeVideoEmbedUrl("http://www.blogger.com/video.g?token=abcdef1234567890"), null);
  assert.equal(parseBloggerNativeVideoEmbedUrl("https://blogger.com/video.g?token=abcdef1234567890"), null);
  assert.equal(parseBloggerNativeVideoEmbedUrl("https://www.blogger.com.evil.test/video.g?token=abcdef1234567890"), null);
  assert.equal(parseBloggerNativeVideoEmbedUrl("https://www.blogger.com/video.g?token=x"), null);
  assert.equal(BLOGGER_NATIVE_VIDEO_MIME, "video/x-blogger-embed");
});

test("native Blogger video embeds require a reachable Blogger HTML player response", async () => {
  const url = "https://www.blogger.com/video.g?token=abcdef1234567890";
  const result = await verifyBloggerNativeVideoEmbed(url, async (requested, init) => {
    assert.equal(requested, url);
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.match(init.headers.accept, /text\/html/);
    return new Response("<html><body>player</body></html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  });
  assert.deepEqual(result, { url, mimeType: BLOGGER_NATIVE_VIDEO_MIME, bytes: null, rangeVerified: false });
  await assert.rejects(() => verifyBloggerNativeVideoEmbed(url, async () =>
    new Response(null, { status: 302, headers: { location: "https://evil.example/player" } })), /HTTP 200/);
  await assert.rejects(() => verifyBloggerNativeVideoEmbed(url, async () =>
    new Response("not a player", { status: 200, headers: { "content-type": "application/json" } })), /HTML response/);
  await assert.rejects(() => verifyBloggerNativeVideoEmbed(url, async () =>
    new Response("", { status: 200, headers: { "content-type": "text/html" } })), /empty response/);
});

test("MIME signatures distinguish supported image and video containers", () => {
  assert.equal(bloggerMediaSignatureMatches("image/png", png), true);
  assert.equal(bloggerMediaSignatureMatches("video/mp4", mp4), true);
  assert.equal(bloggerMediaSignatureMatches("image/jpeg", png), false);
  assert.equal(bloggerMediaSignatureMatches("video/webm", mp4), false);
  assert.equal(bloggerMediaSignatureMatches("application/pdf", png), false);
});

test("registration performs an uncached, redirect-free Blogger range read and validates MIME and bytes", async () => {
  let seen;
  const result = await verifyBloggerMediaReference(
    "https://blogger.googleusercontent.com/img/b/R29v/example.png",
    "image", "image/png", png.length,
    async (url, init) => { seen = { url, init }; return mockRange(png, "image/png", png.length); },
  );
  assert.equal(result.rangeVerified, true);
  assert.equal(result.bytes, png.length);
  assert.equal(seen.init.method, "GET");
  assert.equal(seen.init.redirect, "manual");
  assert.equal(seen.init.headers.range, "bytes=0-63");
  assert.equal(seen.init.cf.cacheTtl, 0);
});

test("registration rejects redirects, MIME mismatches, invalid signatures and byte-count mismatches", async () => {
  const url = "https://blogger.googleusercontent.com/img/b/R29v/example.png";
  await assert.rejects(() => verifyBloggerMediaReference(url, "image", "image/png", null,
    async () => new Response(null, { status: 302, headers: { location: "https://evil.test/x" } })), /readable media response/);
  await assert.rejects(() => verifyBloggerMediaReference(url, "image", "image/png", null,
    async () => mockRange(png, "text/html")), /content type/);
  await assert.rejects(() => verifyBloggerMediaReference(url, "image", "image/png", null,
    async () => mockRange(mp4, "image/png")), /bytes do not match/);
  await assert.rejects(() => verifyBloggerMediaReference(url, "image", "image/png", 999,
    async () => mockRange(png, "image/png")), /size does not match/);
  for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, -1, 2 * 1024 * 1024 * 1024 + 1]) {
    await assert.rejects(() => verifyBloggerMediaReference(url, "image", "image/png", invalid,
      async () => { throw new Error("network must not be reached"); }), /Invalid expected Blogger media size/);
  }
});

test("video registration requires byte-range streaming and a real MP4 signature", async () => {
  const url = "https://blogger.googleusercontent.com/video/example.mp4";
  const result = await verifyBloggerMediaReference(url, "video", "video/mp4", mp4.length,
    async () => mockRange(mp4, "video/mp4", mp4.length));
  assert.equal(result.rangeVerified, true);
  await assert.rejects(() => verifyBloggerMediaReference(url, "video", "video/mp4", null,
    async () => new Response(mp4, { status: 200, headers: { "content-type": "video/mp4" } })), /byte-range streaming/);
});

test("automatic image MIME discovery verifies Blogger-hosted bytes before registration", async () => {
  let seenAccept = "";
  const result = await verifyBloggerMediaReference(
    "https://blogger.googleusercontent.com/img/b/R29v/example.png",
    "image", "auto", null,
    async (_url, init) => {
      seenAccept = init.headers.accept;
      return mockRange(png, "image/png", png.length);
    },
  );
  assert.equal(seenAccept, "image/*");
  assert.equal(result.mimeType, "image/png");
  assert.equal(result.bytes, png.length);
  await assert.rejects(() => verifyBloggerMediaReference(
    "https://blogger.googleusercontent.com/img/b/R29v/example.png",
    "image", "auto", null,
    async () => mockRange(mp4, "video/mp4", mp4.length),
  ), /content type/);
});

test("Cloudflare media IDs redirect to verified Blogger origins and never relay binary bytes", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  const start = worker.indexOf('if(p.startsWith("/media/")');
  const end = worker.indexOf('if(p==="/api/upload"', start);
  assert.ok(start >= 0 && end > start);
  const route = worker.slice(start, end);
  assert.ok(route.includes("parseBloggerMediaUrl(asset.media_url)"));
  assert.ok(route.includes("parseBloggerNativeVideoEmbedUrl(asset.media_url)"));
  assert.ok(route.includes('storage_provider!=="blogger"'));
  assert.ok(route.includes("status:302"));
  assert.ok(route.includes("location:target.href"));
  assert.ok(route.includes('"cache-control":"no-store"'));
  assert.ok(!route.includes("fetch("));
  assert.ok(!route.includes("upstream.body"));
});

test("Mail2Blogger image ingestion and Blogger editor video use the shared picker", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  const composer = readFileSync("src/main.tsx", "utf8");
  const picker = readFileSync("src/BloggerMediaPicker.tsx", "utf8");
  const orchestrator = readFileSync("src/media-upload-orchestrator.ts", "utf8");
  const routeStart = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const routeEnd = worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){', routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const mailRoute = worker.slice(routeStart, routeEnd);
  assert.ok(mailRoute.includes("buildMail2BloggerMimeMessage"));
  assert.ok(mailRoute.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
  assert.ok(mailRoute.includes("mail2bloggerAccessToken"));
  assert.ok(mailRoute.includes("emailAccepted:true"));
  assert.ok(!mailRoute.includes("blogger.googleapis.com/upload"));
  assert.ok(!mailRoute.includes("Content-Transfer-Encoding: binary"));
  assert.ok(!mailRoute.includes("createBloggerMultipartStream"));
  assert.ok(!composer.includes("xhr.send(item.file)"));
  assert.ok(!composer.includes("uploadLocalMediaToBlogger"));
  assert.ok(composer.includes("BloggerMediaPicker"));
  assert.ok(picker.includes("Upload image to Blogger"));
  assert.ok(picker.includes("Prepare Blogger video draft"));
  assert.ok(picker.includes("Open Blogger separately"));
  assert.ok(picker.includes("writePending(result,purpose,ownerId)"));
  assert.ok(picker.includes("autoVerifyKey.current"));
  assert.ok(orchestrator.includes("/api/media/upload"));
  assert.ok(orchestrator.includes("deliveryMode: \"mail2blogger\""));
  assert.ok(orchestrator.includes("deliveryMode: \"blogger_editor\""));
  assert.ok(orchestrator.includes("rotateBloggerMediaIdempotencyKeyFromMetadata"));
  assert.ok(worker.includes('if(p==="/api/media/upload-status"&&r.method==="GET")'));
  assert.ok(worker.includes("Direct Blogger URL registration is disabled"));
  assert.ok(worker.includes("Public Blogger media cannot be attached to private community discussions"));
  assert.ok(worker.includes('const mediaUnavailable=c.privacy==="private"&&parsed.length>0;'));
  assert.ok(worker.includes("mediaUnavailable:mediaUnavailable?true:undefined"));
  assert.ok(worker.includes("media:mediaUnavailable?[]:parsed"));
  assert.ok(composer.includes("p.mediaUnavailable"));
});

test("Blogger native player VIDEO_CONFIG streams are parsed without executing JavaScript",()=>{
  const html='<script>var VIDEO_CONFIG = {"streams":[{"play_url":"https://blogger.googleusercontent.com/video/clip.mp4"},{"play_url":"https://1.bp.blogspot.com/video/clip.webm"},{"play_url":"https://evil.example/clip.mp4"}]};</script>';
  assert.deepEqual(extractBloggerNativeVideoStreamUrls(html),[
    "https://blogger.googleusercontent.com/video/clip.mp4",
    "https://1.bp.blogspot.com/video/clip.webm",
    "https://evil.example/clip.mp4",
  ]);
  assert.deepEqual(extractBloggerNativeVideoStreamUrls('<script>var VIDEO_CONFIG = {"streams":[{"play_url":"x"}]};</script>'),["x"]);
  assert.deepEqual(extractBloggerNativeVideoStreamUrls('<script>var VIDEO_CONFIG = {"streams":[{"play_url":"x"}];</script>'),[]);
  assert.deepEqual(extractBloggerNativeVideoStreamUrls("window.location='https://evil.example';"),[]);
  assert.deepEqual(extractBloggerNativeVideoStreamUrls("x".repeat(3*1024*1024+1)),[]);
});

test("public Blogger video resolver extracts and range-verifies native player renditions before iframe fallback",()=>{
  const worker=readFileSync("worker/index.ts","utf8");
  const start=worker.indexOf('if(p==="/api/public/blogger-video"&&r.method==="GET"){');
  const end=worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET"){',start);
  const route=worker.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.ok(route.includes('fetch(player.href'));
  assert.ok(route.includes('extractBloggerNativeVideoStreamUrls(playerHtml)'));
  assert.ok(route.includes('verifyBloggerMediaReference(candidate,"video","auto",null)'));
  assert.ok(route.includes('item?.rangeVerified'));
  assert.ok(route.includes('playerMode:"native"')&&route.includes('rangeVerified:true'));
  assert.ok(route.includes('playerMode:"blogger_native"')&&route.includes('rangeVerified:false'));
  assert.ok(route.includes('"cache-control":"no-store"'));
});
