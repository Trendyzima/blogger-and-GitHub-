import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("src/main.tsx", "utf8");
const composerCss = readFileSync("src/composer-usability.css", "utf8");
const feedCss = readFileSync("src/quality-polish.css", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const mediaDocs = readFileSync("docs/MEDIA_STORAGE.md", "utf8");

test("composer supports device picker and drag/drop without pretending files were uploaded", () => {
  assert.ok(app.includes("onDragOver={e=>{e.preventDefault();setMediaDragActive(true)}}"));
  assert.ok(app.includes("addLocalMedia(e.dataTransfer.files)"));
  assert.ok(app.includes("Local preview only — not uploaded"));
  assert.ok(app.includes("Blogger’s editor performs the actual file upload."));
  assert.ok(app.includes("Prepare Blogger upload draft"));
  assert.ok(app.includes("/api/media/upload-session"));
  assert.ok(app.includes("This file is only a local preview and has not been uploaded."));
  assert.ok(!app.includes("API_BASE+\"/api/media/upload\""));
  assert.ok(worker.includes('p==="/api/media/upload"&&r.method==="POST"'));
  assert.ok(worker.includes("Plaintext media uploads are disabled"));
  assert.ok(worker.includes("},410)"));
  assert.ok(app.includes("localMedia.length>0"));
});

test("media picker enforces explicit MIME types, count and byte limits", () => {
  for (const mime of ["image/jpeg","image/png","image/gif","image/webp","image/avif","video/mp4","video/webm","video/ogg"]) assert.ok(app.includes(mime));
  assert.ok(app.includes("localMedia.length+uniqueFiles.length>10"));
  assert.ok(app.includes("file.size>15*1024*1024"));
  assert.ok(app.includes("videoFiles[0].size>25*1024*1024"));
  assert.ok(app.includes("50*1024*1024"));
  assert.ok(app.includes("URL.revokeObjectURL"));
});

test("composer switches media mode safely and does not send local-only files to Blogger", () => {
  assert.ok(app.includes("switchComposerType="));
  assert.ok(app.includes("!!localMedia.length"));
  assert.ok(app.includes("const clearLocalMedia="));
  assert.ok(!app.includes('setRequestHeader("idempotency-key"'));
  assert.ok(!app.includes("uploadLocalMediaToBlogger"));
  assert.ok(app.includes('draftType==="video"&&draftVideoUrl.trim()'));
});

test("registered Blogger media is loaded when the composer opens and delivered through Testagram", () => {
  assert.ok(app.includes('page!=="media"&&!composerOpen'));
  assert.ok(app.includes('API_BASE+"/media/"+asset.id'));
  assert.ok(worker.includes('p.startsWith("/media/")'));
  assert.ok(worker.includes("storage_provider='blogger'"));
});

test("media studio has responsive dropzone, selection grid and mobile controls", () => {
  for (const token of [".compose-media-dropzone", ".is-dragging", ".compose-local-media-grid", ".compose-registered-media-grid", "@media(max-width:600px)", "prefers-reduced-motion"]) {
    assert.ok(composerCss.includes(token), `missing composer style: ${token}`);
  }
  assert.ok(feedCss.includes("object-fit:contain;object-position:center"));
});

test("media library registration captures the declared format and image dimensions", () => {
  assert.ok(app.includes("mimeType:mediaMimeType"));
  assert.ok(app.includes("width:mediaDimensions?.width,height:mediaDimensions?.height"));
  assert.ok(app.includes("mediaDimensions.width+\" × \"+mediaDimensions.height"));
  assert.ok(app.includes("image/avif"));
  assert.ok(composerCss.includes("compose-media-dropzone"));
  assert.ok(feedCss.includes(".media-registration-preview"));
});

test("publishing stays Testagram-native rather than implying an external Blogger navigation", () => {
  assert.ok(app.includes("Publish to Testagram"));
  assert.ok(app.includes("◎ Testagram"));
  assert.ok(!app.includes("Publish to Blogger ↗"));
});

test("registered Blogger media is verified against origin bytes, MIME and uncached range delivery", () => {
  const verifier = readFileSync("worker/blogger-media.ts", "utf8");
  assert.ok(verifier.includes("redirect:\"error\""));
  assert.ok(verifier.includes("cf:{cacheTtl:0}"));
  assert.ok(verifier.includes("bloggerMediaSignatureMatches"));
  assert.ok(verifier.includes("expectedBytes"));
  assert.ok(worker.includes("verifyBloggerMediaReference(mediaUrl.href,mediaType,mime"));
});

test("Blogger-native media remains Blogger-hosted and direct binary upload is disabled", () => {
  assert.ok(worker.includes('p==="/api/media/upload"&&r.method==="POST"'));
  const legacyUploadStart=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const legacyUploadEnd=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){',legacyUploadStart);
  const legacyUploadRoute=worker.slice(legacyUploadStart,legacyUploadEnd);
  assert.ok(legacyUploadRoute.includes("Plaintext media uploads are disabled"));
  assert.ok(legacyUploadRoute.includes("},410)"));
  assert.ok(!legacyUploadRoute.includes("uploadType"));
  assert.ok(!legacyUploadRoute.includes("createBloggerMultipartStream"));
  assert.ok(mediaDocs.includes("Blogger is the canonical binary store"));
  assert.ok(mediaDocs.includes("Cloudflare D1 stores metadata and stable references only"));
});


test("X-inspired social presentation is applied without changing Testagram identity or navigation", () => {
  const main = readFileSync("src/main.tsx", "utf8");
  const socialCss = readFileSync("src/x-social-experience.css", "utf8");
  assert.ok(main.includes('import "./x-social-experience.css";'));
  for (const token of [
    ".app-shell .posts-list{display:grid;gap:0}",
    ".app-shell .post-card{",
    ".app-shell .post-actions",
    ".app-shell .feed-controls",
    "@media(max-width:720px)",
    "prefers-reduced-motion"
  ]) assert.ok(socialCss.includes(token), `missing social presentation rule: ${token}`);
  assert.ok(socialCss.includes("Original Testagram branding"));
  assert.ok(main.includes('setPage("post")'));
  assert.ok(main.includes("isBloggerDomainUrl"));
});


test("composer can publish photo-only and video-only posts after media verification", () => {
  assert.ok(app.includes('Write something or attach verified Blogger media before publishing.'));
  assert.ok(app.includes("draftSelectedImages.length"));
  assert.ok(app.includes("Import media from Blogger"));
  assert.ok(app.includes("Synchronize selected draft"));
  assert.ok(app.includes("Synchronize selected scheduled post"));
  assert.ok(app.includes("Select this Blogger-hosted public image"));
  assert.ok(app.includes("Select this Blogger-hosted public video"));
  assert.ok(app.includes('draftType==="video"&&draftVideoUrl.trim()'));
  assert.ok(app.includes('draftType==="video"?"Testagram video":"Testagram photo"'));
});


test("Blogger media handoff links follow Google's supported management surfaces",()=>{
  assert.ok(app.includes("Open connected Blogger drafts"));
  assert.ok(app.includes("https://www.blogger.com/mediamanager"));
  assert.ok(app.includes("Manage Blogger videos in Settings"));
  assert.ok(app.includes("Blogger may optimize uploaded images"));
  assert.ok(app.includes("media you own or have permission to publish"));
  assert.ok(composerCss.includes(".compose-blogger-media-links"));
  assert.ok(composerCss.includes("@media(max-width:600px)"));
  assert.ok(mediaDocs.includes("Google Blogger publishing and media quality requirements"));
  assert.ok(mediaDocs.includes("Do not automate private editor endpoints"));
  assert.ok(mediaDocs.includes("Blogger-native video embeds as provider-owned players"));
});
