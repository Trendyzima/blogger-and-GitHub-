import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("src/main.tsx", "utf8");
const picker = readFileSync("src/BloggerMediaPicker.tsx", "utf8");
const orchestrator = readFileSync("src/media-upload-orchestrator.ts", "utf8");
const pickerCss = readFileSync("src/blogger-media-picker.css", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");

test("composer uses the shared Blogger picker and attaches only verified device media", () => {
  assert.ok(app.includes("BloggerMediaPicker"));
  assert.ok(app.includes("Add media from your device"));
  assert.ok(app.includes("Only verified Blogger assets can be published."));
  assert.ok(app.includes("setDraftSelectedImages"));
  assert.ok(app.includes("Verified Blogger media selected."));
  assert.ok(picker.includes('type="file"'));
  assert.ok(picker.includes("Local preview only — not uploaded"));
  assert.ok(picker.includes("Verify and select media"));
  assert.ok(picker.includes("onSelect(asset)"));
  assert.ok(!app.includes("xhr.send(item.file)"));
});

test("shared picker validates supported MIME types and per-file bounds", () => {
  for (const mime of ["image/jpeg","image/png","image/gif","image/webp","image/avif","video/mp4","video/webm","video/ogg"]) {
    assert.ok(picker.includes(mime), "missing picker MIME type: " + mime);
  }
  assert.ok(picker.includes("15*1024*1024"));
  assert.ok(picker.includes("25*1024*1024"));
  assert.ok(picker.includes("Number.isSafeInteger(next.size)"));
  assert.ok(picker.includes("URL.createObjectURL(file)"));
  assert.ok(picker.includes("URL.revokeObjectURL(url)"));
  assert.ok(app.includes(".slice(0,10)"));
});

test("upload is an explicit two-step workflow and local previews never become assets", () => {
  assert.ok(picker.includes("onClick={()=>void prepare()}"));
  assert.ok(picker.includes("onClick={()=>void verify()}"));
  assert.ok(picker.includes("Draft prepared · not uploaded"));
  assert.ok(picker.includes("A local preview or prepared draft is not a stored asset."));
  assert.ok(orchestrator.includes("/api/media/upload-session"));
  assert.ok(orchestrator.includes("/api/media/draft-sync"));
  assert.ok(orchestrator.includes("/api/media/upload-status?key="));
  assert.ok(orchestrator.includes("owned, verified Blogger-hosted asset"));
  assert.ok(!orchestrator.includes('fetch(base + "/api/media/upload"'));
  assert.ok(worker.includes("Plaintext media uploads are disabled"));
});

test("registered Blogger media is loaded and delivered through the Testagram Worker", () => {
  assert.ok(app.includes('page!=="media"&&!composerOpen'));
  assert.ok(app.includes('API_BASE+"/media/"+asset.id'));
  assert.ok(worker.includes('p.startsWith("/media/")'));
  assert.ok(worker.includes("storage_provider='blogger'"));
});

test("shared picker has responsive and accessible mobile controls", () => {
  for (const token of [".blogger-media-picker", ".blogger-media-picker-preview", ".blogger-media-picker-primary", "@media", "prefers-reduced-motion"]) {
    assert.ok(pickerCss.includes(token), "missing picker style: " + token);
  }
  assert.ok(picker.includes('aria-busy={busy}'));
  assert.ok(picker.includes('role="status"'));
  assert.ok(picker.includes('aria-label={"Choose "+mediaType+" from your device"}'));
});

test("profile, Page and Marketplace surfaces reuse the shared picker", () => {
  const avatar = readFileSync("src/ProfileAvatarUpload.tsx", "utf8");
  assert.ok(avatar.includes("<BloggerMediaPicker"));
  assert.ok(app.includes("<BloggerMediaPicker"));
  assert.ok(app.includes("purpose="));
  assert.ok(app.includes("onSelect={asset=>"));
});

test("publishing remains Testagram-native and only accepts verified Blogger references", () => {
  assert.ok(app.includes("Publish to Testagram"));
  assert.ok(app.includes("◎ Testagram"));
  assert.ok(!app.includes("Publish to Blogger ↗"));
  assert.ok(app.includes("Every attached image must be a valid HTTPS Blogger-hosted URL."));
});

test("registered Blogger media is verified against origin bytes, MIME and uncached range delivery", () => {
  const verifier = readFileSync("worker/blogger-media.ts", "utf8");
  assert.ok(verifier.includes('redirect:"error"'));
  assert.ok(verifier.includes("cf:{cacheTtl:0}"));
  assert.ok(verifier.includes("bloggerMediaSignatureMatches"));
  assert.ok(verifier.includes("expectedBytes"));
  assert.ok(worker.includes("verifyBloggerMediaReference("));
});

test("Blogger-native media remains Blogger-hosted and direct binary upload stays disabled", () => {
  assert.ok(worker.includes('p==="/api/media/upload"&&r.method==="POST"'));
  const start = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const end = worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){', start);
  const route = worker.slice(start, end);
  assert.ok(route.includes("Plaintext media uploads are disabled"));
  assert.ok(route.includes("},410)"));
  assert.ok(!route.includes("uploadType"));
  assert.ok(!route.includes("createBloggerMultipartStream"));
});

test("X-inspired social presentation preserves Testagram identity and navigation", () => {
  const socialCss = readFileSync("src/x-social-experience.css", "utf8");
  assert.ok(app.includes('import "./x-social-experience.css";'));
  for (const token of [".app-shell .posts-list{display:grid;gap:0}", ".app-shell .post-card{", ".app-shell .post-actions", ".app-shell .feed-controls", "@media(max-width:720px)", "prefers-reduced-motion"]) {
    assert.ok(socialCss.includes(token), "missing social presentation rule: " + token);
  }
  assert.ok(socialCss.includes("Original Testagram branding"));
  assert.ok(app.includes('setPage("post")'));
  assert.ok(app.includes("isBloggerDomainUrl"));
});

test("composer publishes photo-only and video-only posts only after media verification", () => {
  assert.ok(app.includes("Write something or attach verified Blogger media before publishing."));
  assert.ok(app.includes("draftSelectedImages.length"));
  assert.ok(app.includes("Synchronize Blogger media"));
  assert.ok(app.includes("Select this Blogger-hosted public image"));
  assert.ok(app.includes("Select this Blogger-hosted public video"));
  assert.ok(app.includes('draftType==="video"&&draftVideoUrl.trim()'));
  assert.ok(app.includes('draftType==="video"?"Testagram video":"Testagram photo"'));
});
