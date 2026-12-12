import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=(path)=>readFileSync(path,"utf8");
const app=read("src/main.tsx");
const picker=read("src/BloggerMediaPicker.tsx");
const pickerCss=read("src/blogger-media-picker.css");
const mediaOrchestrator=read("src/media-upload-orchestrator.ts");
const composerCss=read("src/composer-usability.css");
const feedCss=read("src/quality-polish.css");
const worker=read("worker/index.ts");
const mediaDocs=read("docs/MEDIA_STORAGE.md");

test("composer uses the shared Blogger picker and never calls a local preview an uploaded asset",()=>{
 assert.ok(app.includes("BloggerMediaPicker"));
 assert.ok(app.includes("Testagram post video"));
 assert.ok(app.includes("Testagram post photo"));
 assert.ok(app.includes("Only verified Blogger assets can be published."));
 assert.ok(picker.includes('type="file"'));
 assert.ok(picker.includes("Local preview only — not uploaded"));
 assert.ok(picker.includes("Draft prepared · not uploaded"));
 assert.ok(picker.includes("prepareBloggerMediaUpload"));
 assert.ok(picker.includes("verifyBloggerMediaUpload"));
 assert.ok(picker.includes("onSelect(asset)"));
 assert.ok(picker.includes("Blogger's web editor"));
 assert.ok(picker.includes("official Android app"));
 assert.ok(mediaOrchestrator.includes("/api/media/upload-session"));
 assert.ok(mediaOrchestrator.includes("/api/media/draft-sync"));
 assert.ok(mediaOrchestrator.includes("/api/media/upload-status?key="));
});

test("shared picker validates media MIME and defers byte limits to Blogger",()=>{
 for(const mime of ["image/jpeg","image/png","image/gif","image/webp","image/avif","video/mp4","video/webm","video/ogg"])assert.ok(picker.includes(mime),mime);
 assert.ok(!picker.includes("15*1024*1024"));
 assert.ok(!picker.includes("25*1024*1024"));
 assert.ok(!mediaOrchestrator.includes("IMAGE_LIMIT"));
 assert.ok(!mediaOrchestrator.includes("VIDEO_LIMIT"));
 assert.ok(mediaOrchestrator.includes("file.size < 1"));
 assert.ok(picker.includes("Blogger applies its own current upload limits"));
 assert.ok(picker.includes("URL.createObjectURL"));
 assert.ok(picker.includes("URL.revokeObjectURL"));
 assert.ok(picker.includes("Number.isSafeInteger(next.size)"));
 assert.ok(app.includes(".slice(0,10)"),"composer caps attached photos at ten");
});

test("composer attaches only verified Blogger references and has no plaintext upload path",()=>{
 assert.ok(app.includes("switchComposerType="));
 assert.ok(app.includes("draftSelectedImages.length"));
 assert.ok(app.includes('draftType==="video"&&draftVideoUrl.trim()'));
 assert.ok(app.includes("asset.blog_id===draftBlogId")||app.includes("item.blog_id===draftBlogId"));
 assert.ok(app.includes("asset.id"));
 assert.ok(!app.includes('API_BASE+"/api/media/upload"'));
 assert.ok(!app.includes("uploadLocalMediaToBlogger"));
 assert.ok(!picker.includes("fetch("));
 assert.ok(!picker.includes("FormData"));
 assert.ok(!picker.includes("body:file"));
 const uploadStart=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
 const uploadEnd=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){',uploadStart);
 assert.ok(uploadStart>=0&&uploadEnd>uploadStart);
 const uploadRoute=worker.slice(uploadStart,uploadEnd);
 assert.ok(uploadRoute.includes("Plaintext media uploads are disabled"));
 assert.ok(uploadRoute.includes("},410)"));
 assert.ok(!uploadRoute.includes("createBloggerMultipartStream"));
});

test("registered Blogger media loads with owner-scoped IDs and streams through Testagram",()=>{
 assert.ok(app.includes('page!=="media"&&!composerOpen'));
 assert.ok(app.includes('API_BASE+"/media/"+asset.id'));
 assert.ok(worker.includes('p.startsWith("/media/")'));
 assert.ok(worker.includes("storage_provider='blogger'"));
});

test("shared media picker is responsive and respects reduced-motion styling",()=>{
 for(const token of [".blogger-media-picker",".blogger-media-picker-preview",".blogger-media-picker-steps","@media(max-width:520px)"])assert.ok(pickerCss.includes(token),token);
 assert.ok(composerCss.includes(".compose-registered-media-grid"));
 assert.ok(feedCss.includes("object-fit:contain;object-position:center"));
});

test("media metadata upserts preserve known dimensions and duration when refresh values are absent",()=>{
 assert.ok(app.includes("width:asset.width??null,height:asset.height??null"));
 assert.ok(worker.includes("width=COALESCE(excluded.width,media_assets.width)"));
 assert.ok(worker.includes("height=COALESCE(excluded.height,media_assets.height)"));
 assert.ok(worker.includes("duration_seconds=COALESCE(excluded.duration_seconds,media_assets.duration_seconds)"));
 assert.ok(worker.includes("alt_text=COALESCE(NULLIF(excluded.alt_text,''),media_assets.alt_text)"));
});

test("publishing stays Testagram-native rather than implying external Blogger navigation",()=>{
 assert.ok(app.includes("Publish to Testagram"));
 assert.ok(app.includes("◎ Testagram"));
 assert.ok(!app.includes("Publish to Blogger ↗"));
 for(const forbidden of ["https://draft.blogger.com/blog/posts/","https://www.blogger.com/mediamanager","https://www.blogger.com/blog/post/edit/"])assert.ok(!app.includes(forbidden),forbidden);
});

test("registered Blogger media is verified against origin bytes, MIME and uncached range delivery",()=>{
 const verifier=read("worker/blogger-media.ts");
 assert.ok(verifier.includes('redirect:"error"'));
 assert.ok(verifier.includes("cf:{cacheTtl:0}"));
 assert.ok(verifier.includes("bloggerMediaSignatureMatches"));
 assert.ok(verifier.includes("expectedBytes"));
 assert.ok(worker.includes("verifyBloggerMediaReference"));
 assert.ok(worker.includes("const mediaUrl=verified.url"));
});

test("Blogger-native media remains Blogger-hosted and direct binary upload is disabled",()=>{
 assert.ok(worker.includes('p==="/api/media/upload"&&r.method==="POST"'));
 assert.ok(mediaDocs.includes("Blogger is the canonical binary store"));
 assert.ok(mediaDocs.includes("Cloudflare D1 stores metadata and stable references only"));
 assert.ok(mediaDocs.includes("Cloudflare R2"));
 assert.ok(!mediaDocs.includes("stores image or video bytes in Cloudflare"));
});

test("X-inspired social presentation is applied without changing Testagram identity or navigation",()=>{
 const socialCss=read("src/x-social-experience.css");
 assert.ok(app.includes('import "./x-social-experience.css";'));
 for(const token of [".app-shell .posts-list{display:grid;gap:0}",".app-shell .post-card{",".app-shell .post-actions",".app-shell .feed-controls","@media(max-width:720px)","prefers-reduced-motion"])assert.ok(socialCss.includes(token),token);
 assert.ok(socialCss.includes("Original Testagram branding"));
 assert.ok(app.includes('setPage("post")'));
 assert.ok(app.includes("isBloggerDomainUrl"));
});

test("composer can publish photo-only and video-only posts after verification and synchronization",()=>{
 assert.ok(app.includes("Write something or attach verified Blogger media before publishing.")||app.includes("Only verified Blogger assets can be published."));
 assert.ok(app.includes("draftSelectedImages.length"));
 assert.ok(app.includes("Synchronize Blogger media"));
 assert.ok(app.includes("Synchronize selected draft"));
 assert.ok(app.includes("Synchronize selected scheduled post"));
 assert.ok(app.includes("Select this Blogger-hosted public image"));
 assert.ok(app.includes("Select this Blogger-hosted public video"));
 assert.ok(app.includes('draftType==="video"&&draftVideoUrl.trim()'));
});
