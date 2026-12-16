import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=path=>readFileSync(path,"utf8");
const app=read("src/main.tsx");
const picker=read("src/BloggerMediaPicker.tsx");
const orchestrator=read("src/media-upload-orchestrator.ts");
const worker=read("worker/index.ts");
const docs=read("docs/MEDIA_STORAGE.md");
const css=read("src/blogger-media-picker.css");

test("connected Blogger IDs are normalized before composer readiness is evaluated",()=>{
 assert.ok(app.includes('connectedBlogs.map(blog=>({...blog,blog_id:String(blog.blog_id??"").trim()}))'));
 assert.ok(app.includes('const normalizedDraftBlogId=String(draftBlogId||"").trim()'));
 assert.ok(app.includes('blog.blog_id===normalizedDraftBlogId'));
 assert.ok(app.includes('String(d.preferredBlogId||d.blogs[0].blog_id||"").trim()'));
});

test("composer uses the shared picker and attaches only verified Blogger assets",()=>{
 assert.ok(app.includes("BloggerMediaPicker"));
 assert.ok(app.includes('purpose="Testagram post photos" mediaType="image"'));
 assert.ok(app.includes('purpose="Testagram post video" mediaType="video"'));
 assert.ok(app.includes("verifyBloggerMediaUpload(API_BASE,prepared,progress=>setMediaUploadProgress"));
 assert.ok(app.includes("uploadedLocalAssets.map(asset=>asset.media_url)"));
 assert.ok(app.includes('<details className="compose-youtube-secondary"><summary>Use YouTube instead (optional)</summary>'));
 assert.ok(app.includes("type BloggerMediaUploadProgress"));
 assert.ok(app.includes("onProgress:progress=>setMediaUploadProgress"));
 assert.ok(app.includes("verifyBloggerMediaUpload(API_BASE,prepared,progress=>setMediaUploadProgress"));
 assert.ok(app.includes("Post photo upload progress"));
 assert.ok(app.includes("removeLocalMedia(item.id);if(result.privacyStatus"));
 assert.ok(app.includes("Blogger is the primary video destination."));
 assert.ok(app.includes("Connect a Blogger destination to upload photos. Text-only posts can be published directly to Testagram without Blogger."));
 assert.ok(app.includes("draftSelectedImages"));
 assert.ok(app.includes("Synchronize selected draft") && app.includes("Synchronize selected scheduled post"));
 assert.ok(picker.includes("onSelect(asset)"));
 assert.ok(!app.includes("xhr.send(item.file)"));
 assert.ok(!picker.includes("FormData"));
});

test("local images are ingested directly through Mail2Blogger and auto-verified",()=>{
 for(const token of ["Upload image to Blogger","deliveryMode==="+"\"mail2blogger\"","Image sent through Blogger's official email-post feature","Check upload status","writePending(result,purpose,ownerId)","readPending(ownerId,blogId,purpose,mediaType)","autoVerifyKey.current"]) assert.ok(picker.includes(token),token);
 assert.ok(orchestrator.includes('base + "/api/media/upload"'));
 assert.ok(orchestrator.includes("postBloggerImageForm"));
 assert.ok(orchestrator.includes("xhr.upload.onprogress"));
 assert.ok(orchestrator.includes('phase:"uploading"'));
 assert.ok(picker.includes('progress.phase==="uploading"'));
 assert.ok(picker.includes('aria-label="Photo upload progress"'));
 assert.ok(orchestrator.includes("buildMail2BloggerMimeMessage")===false,"MIME construction belongs in the Worker, not the browser");
 assert.ok(worker.includes("buildMail2BloggerMimeMessage"));
 assert.ok(worker.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
 assert.ok(orchestrator.includes('deliveryMode: "mail2blogger"'));
 assert.ok(orchestrator.includes("/api/media/upload-status?key="));
 assert.ok(orchestrator.includes("rotateBloggerMediaIdempotencyKeyFromMetadata"));
});

test("the selected composer video is handed directly to the Blogger picker without a second device selection",()=>{
 assert.ok(picker.includes("initialFile?:File|null"));
 assert.ok(picker.includes("initialFileSeen.current===initialFile"));
 assert.ok(app.includes('initialFile={localMedia.find(item=>item.file.type.startsWith("video/"))?.file||null}'));
 assert.ok(app.includes("you do not need to choose the same file twice"));
});

test("Blogger-native video upload is the primary composer destination with YouTube optional",()=>{
 assert.ok(app.includes("Blogger is the primary video destination."));
 assert.ok(app.includes("Upload photos and video to your Blogger blog"));
 assert.ok(app.includes('purpose="Testagram post photos" mediaType="image"'));
 assert.ok(app.includes('purpose="Testagram post video" mediaType="video"'));
 assert.ok(app.includes("YouTube is an optional secondary destination."));
 assert.ok(app.includes('<details className="compose-youtube-secondary"><summary>Use YouTube instead (optional)</summary>'));
 assert.ok(picker.includes("Prepare Blogger video draft"));
 assert.ok(picker.includes("Open exact Blogger draft"));
 assert.ok(picker.includes("href={pending.editUrl}"));
 assert.ok(picker.includes('url.hostname==="www.blogger.com"'));
 assert.ok(picker.includes('url.pathname.startsWith("/blog/post/edit/")'));
 assert.ok(picker.includes("No video bytes have been uploaded yet"));
 assert.ok(picker.includes("Open Blogger separately"));
 assert.ok(orchestrator.includes('/api/media/upload-session'));
 assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
 assert.ok(worker.includes('if(p==="/api/media/upload-session"&&r.method==="POST"){'));
 assert.ok(worker.includes("binaryUploaded:false"));
 assert.ok(worker.includes("youtube_upload_scope_missing"));
 assert.ok(worker.includes("youtube_upload_jobs"));
 assert.ok(worker.includes("sendYouTubeResumableChunk"));
 assert.ok(worker.includes("uploadEnabled:!!connection"));
});

test("device file formats, optimization and byte limits match the shared orchestrator",()=>{
 for(const mime of ["image/jpeg","image/png","image/gif","video/mp4","video/webm","video/ogg"]) assert.ok(picker.includes(mime),mime);
 assert.ok(picker.includes("12*1024*1024"));
 assert.ok(!picker.includes("VIDEO_LIMIT"));
 assert.ok(!picker.includes("25*1024*1024"));
 assert.ok(picker.includes("Choose a non-empty video file."));
 assert.ok(!orchestrator.includes("VIDEO_LIMIT"));
 assert.ok(orchestrator.includes("Choose a non-empty video file."));
 assert.ok(orchestrator.includes("DIRECT_BLOGGER_IMAGE_LIMIT = 3 * 1024 * 1024"));
 assert.ok(orchestrator.includes("file.type !== \"image/jpeg\""));
 assert.ok(orchestrator.includes("PNG or GIF is larger than 3 MB"));
 assert.ok(picker.includes("image/webp")&&picker.includes("image/avif"));
 assert.ok(orchestrator.includes("hasAnimatedContainerSignature"));
 assert.ok(orchestrator.includes("normalizeBloggerImageFile"));
 assert.ok(app.includes("image/jpeg,image/png,image/gif,image/webp,image/avif"));
});

test("pending upload state survives reload without storing file bytes or provider secrets",()=>{
 assert.ok(picker.includes("testagram:blogger-media-pending:v1:"));
 assert.ok(picker.includes("localStorage.setItem"));
 assert.ok(picker.includes("localStorage.getItem"));
 assert.ok(picker.includes("localStorage.removeItem"));
 assert.ok(picker.includes("ownerId"));
 assert.ok(orchestrator.includes("fileMetadata"));
 assert.ok(!picker.includes("JSON.stringify(pending)"));
 assert.ok(orchestrator.includes("sessionStorage"));
 assert.ok(worker.includes("request_fingerprint"));
});

test("profile, reply, Page and Marketplace features use the same shared upload path",()=>{
 const avatar=read("src/ProfileAvatarUpload.tsx");
 const marketplace=read("src/marketplace.tsx");
 assert.ok(avatar.includes("<BloggerMediaPicker"));
 assert.ok(avatar.includes("ownerId={ownerId}"));
 assert.ok(marketplace.includes("<BloggerMediaPicker"));
 assert.ok(marketplace.includes("ownerId={ownerId}"));
 for(const token of ['purpose="Threaded reply attachment"','purpose="Threaded reply video"','purpose="Page square logo"','purpose="Page cover image"','purpose="Profile cover image"','purpose={mediaKind==="image"?"Media library photo":"Media library video"}']) assert.ok(app.includes(token),token);
 assert.ok(app.includes("ownerId={accountUser?.id||\"\"}"));
});

test("Worker requires owned verified media IDs and blocks public Blogger media in private communities",()=>{
 assert.ok(worker.includes("Direct Blogger URL registration is disabled"));
 assert.ok(worker.includes("Public Blogger media cannot be attached to private community discussions"));
 assert.ok(worker.includes("SELECT id,privacy FROM communities WHERE id=? AND status='active'"));
 assert.ok(worker.includes("WHERE id=? AND owner_id=? AND blog_id=? AND storage_provider='blogger'"));
 assert.ok(worker.includes("return json({registered:assetIds.length,assetIds},200)"));
});

test("media delivery and documentation preserve Blogger as the binary host",()=>{
 assert.ok(worker.includes("storage_provider='blogger'"));
 assert.ok(worker.includes("readBoundedResponseBytes"));
 assert.ok(worker.includes('cf:{cacheTtl:0}'));
 assert.ok(docs.includes("Blogger remains the canonical binary host for public images and videos uploaded through each member’s own Blogger editor"));
 assert.ok(docs.includes("Cloudflare D1 stores ownership, upload state, provider IDs, metadata and stable references only"));
 assert.ok(docs.includes("YouTube is an optional secondary destination only when a member explicitly chooses it"));
 assert.ok(docs.includes("resumable YouTube upload session"));
 assert.ok(docs.includes("For Blogger publishing, members can choose their own connected Blogger blog"));
 assert.ok(docs.includes("Private-message attachments must not use public Blogger media"));
 assert.ok(docs.includes("Marketplace"));
 assert.ok(docs.includes("Pages"));
});

test("shared picker styles remain responsive and respect reduced motion",()=>{
 for(const token of [".blogger-media-picker",".blogger-media-picker-preview","@media","prefers-reduced-motion"]) assert.ok(css.includes(token),token);
 assert.ok(picker.includes('aria-busy={busy}'));
 assert.ok(picker.includes('role="status"'));
 assert.ok(picker.includes('URL.revokeObjectURL(url)'));
});
