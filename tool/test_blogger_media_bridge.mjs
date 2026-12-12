import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discoverBloggerDraftMedia, discoverBloggerUploadCandidates } from "../worker/blogger-media-bridge.ts";
import { extractBloggerMediaReferences } from "../worker/publishing.ts";

const worker = readFileSync("worker/index.ts", "utf8");
const ui = readFileSync("src/main.tsx", "utf8");
const orchestrator = readFileSync("src/media-upload-orchestrator.ts", "utf8");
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
  assert.deepEqual(result, { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [], truncated: false });
});

test("bounds draft parsing and deduplicates references", () => {
  assert.deepEqual(discoverBloggerDraftMedia("x".repeat(1_000_001)), { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [], truncated: true });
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
  assert.ok(worker.includes("discoverBloggerDraftMedia(post.content,post.images)"));
  assert.ok(worker.includes("&&!media.truncated"));
  assert.ok(worker.includes("registeredVideos"));
  assert.ok(worker.includes("verifiedDirectVideos"));
  assert.ok(worker.includes('verifyBloggerMediaReference(mediaUrl,"video","auto",null)'));
  assert.ok(worker.includes("failedVideoCount"));
  assert.ok(worker.includes("nativeVideoEmbedUrls"));
  assert.ok(worker.includes("BLOGGER_NATIVE_VIDEO_MIME"));
  assert.ok(worker.includes("verifyBloggerNativeVideoEmbed(mediaUrl)"));
  assert.ok(worker.includes("verifyBloggerNativeVideoEmbed(nativeVideo.href)"));
  assert.ok(worker.includes("verificationMode:nativeVideoUrl?\"blogger-native-video-embed\""));
  assert.ok(worker.includes('draftListUrl.searchParams.set("status",requestedStatus.toLowerCase())'));
  assert.ok(worker.includes('requestedStatus!=="DRAFT"&&requestedStatus!=="LIVE"&&requestedStatus!=="SCHEDULED"'));
  assert.ok(worker.includes('body?.status===undefined?"DRAFT":String(body.status).toUpperCase()'));
  assert.ok(worker.includes('api.searchParams.set("status",requestedStatus.toLowerCase())'));
  assert.ok(worker.includes('api.searchParams.set("orderBy","updated")'));
  assert.ok(worker.includes("selected post is not in the selected Blogger post page"));
  assert.ok(worker.includes('String(post.blog?.id||"")!==blogId'));
  assert.ok(worker.includes('postUrl.searchParams.set("view","AUTHOR")'));
  assert.ok(worker.includes("sourceSyncComplete=failedImageCount===0&&failedVideoCount===0"));
  assert.ok(worker.includes("blogger_media_sources"));
  assert.ok(ui.includes('value={bloggerPostStatus}'));
  assert.ok(ui.includes('<option value="LIVE">Published posts</option>'));
  assert.ok(worker.includes("draftListUrl.searchParams.set(\"pageToken\",draftPageToken)"));
});

test("upload reconciliation uses Blogger's documented lowercase draft status", () => {
  const start=worker.indexOf("async function reconcileMediaUploadJob(");
  const end=worker.indexOf("function bloggerCommentText(",start+1);
  assert.ok(start>=0&&end>start,"upload reconciliation helper must exist");
  const helper=worker.slice(start,end);
  assert.ok(helper.includes('url.searchParams.set("status","draft")'));
  assert.ok(!helper.includes('url.searchParams.set("status","DRAFT")'));
  assert.ok(helper.includes('url.searchParams.set("view","AUTHOR")'));
  assert.ok(helper.includes("isUnpublishedBloggerDraft(item)"));
});

test("composer uses Blogger native upload for local files and permits verified public Blogger media", () => {
  assert.ok(ui.includes("Local preview only — not uploaded"));
  assert.ok(ui.includes("use Insert image or Insert video"));
  assert.ok(orchestrator.includes("metadata only"));
  assert.ok(orchestrator.includes("prepareBloggerMediaUpload"));
  assert.ok(orchestrator.includes("verifyBloggerMediaUpload"));
  assert.ok(ui.includes("Prepare Blogger upload draft"));
  assert.ok(ui.includes("Local preview only — not uploaded"));
  assert.ok(ui.includes("Pending Blogger drafts"));
  assert.ok(ui.includes("Draft ID"));
  assert.ok(ui.includes("Blogger performs binary ingestion through its own supported editor"));
  assert.ok(ui.includes("On Android, open the Blogger app"));
  assert.ok(ui.includes("For videos, use Blogger’s web editor"));
  assert.ok(ui.includes("Synchronize Blogger media"));
  assert.ok(ui.includes("Testagram discovers and verifies Blogger-hosted media references"));
  assert.doesNotMatch(ui, /https:\\/\\/(?:draft\\.)?blogger\\.com\\/(?:blog\\/post\\/edit|blog\\/posts|mediamanager)/,
    "the media composer must not force navigation to Blogger pages");
  assert.doesNotMatch(ui, /Open this Blogger draft|Open Blogger dashboard|Open selected Blogger blog|Manage Blogger images/);
  assert.ok(ui.includes("Blogger’s web editor (or the Android app for photos)") || ui.includes("On Android, open the Blogger app"));
  assert.ok(ui.includes("Prepare Blogger upload draft"));
  assert.ok(orchestrator.includes("/api/media/upload-session"));
  assert.ok(ui.includes("Synchronize Blogger media"));
  assert.ok(ui.includes("/api/media/blogger-drafts?blogId="));
  assert.ok(orchestrator.includes("/api/media/draft-sync"));
  assert.ok(ui.includes("Select this Blogger-hosted public image"));
  assert.ok(ui.includes("Select this Blogger-hosted public video"));
  assert.ok(ui.includes("Register an existing HTTPS Blogger-hosted media URL here; this form does not upload a file."));
  assert.ok(!ui.includes("Upload videos directly from the Testagram composer"));
  assert.ok(!ui.includes("Blogger stores the original binary"));
  assert.ok(ui.includes("This file is only a local preview and has not been uploaded."));
  assert.ok(!ui.includes("uploadLocalMediaToBlogger"));
  assert.ok(!ui.includes("xhr.send(item.file)"));
  assert.ok(!ui.includes('setRequestHeader("idempotency-key",uploadKey)'));
  const uploadStart=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
  const uploadEnd=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){',uploadStart);
  assert.ok(uploadStart>=0 && uploadEnd>uploadStart);
  const uploadRoute=worker.slice(uploadStart,uploadEnd);
  assert.ok(uploadRoute.includes("Plaintext media uploads are disabled"));
  assert.ok(uploadRoute.includes("},410);"));
  assert.ok(!uploadRoute.includes("fetch("));
  assert.ok(!uploadRoute.includes("accessToken("));
  assert.ok(ui.includes("Save on this device"));
  assert.ok(ui.includes("Publish to Testagram"));
});

test("includes Blogger Post images metadata and marks capped discovery incomplete", () => {
  const metadata = discoverBloggerDraftMedia("", [
    { url: "https://blogger.googleusercontent.com/img/a/api-image.jpg" },
    { url: "https://evil.example/not-allowed.jpg" },
  ]);
  assert.deepEqual(metadata.imageUrls, ["https://blogger.googleusercontent.com/img/a/api-image.jpg"]);
  assert.equal(metadata.truncated, false);
  assert.equal(discoverBloggerDraftMedia("", Array(101).fill({url:"https://blogger.googleusercontent.com/a.jpg"})).truncated, true);
  const many = discoverBloggerDraftMedia(Array.from({length: 11}, (_, index) =>
    '<img src="https://blogger.googleusercontent.com/img/a/photo-' + index + '.jpg"/>').join(""));
  assert.equal(many.imageUrls.length, 10);
  assert.equal(many.truncated, true);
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


test("Blogger post discovery is scoped to an owned blog and requests metadata only", () => {
  const start=worker.indexOf('if(p==="/api/media/blogger-drafts"&&r.method==="GET"){');
  const end=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"authorized Blogger draft discovery route must exist");
  const route=worker.slice(start,end);
  assert.match(route,/connected_blogs WHERE blog_id=\? AND user_id=\?/);
  assert.match(route,/requestedStatus!=="DRAFT"&&requestedStatus!=="LIVE"&&requestedStatus!=="SCHEDULED"/);
  assert.match(route,/maxResults","50"/);
  assert.match(route,/fetchBodies","false"/);
  assert.match(route,/orderBy","updated"/);
  assert.match(route,/api.searchParams.set\("status",requestedStatus.toLowerCase\(\)\)/);
  assert.match(route,/contentIncluded:false/);
  assert.match(route,/status:requestedStatus/);
  assert.match(route,/drafts:posts/);
  assert.match(route,/pageToken/);
});

test("discovers Blogger responsive srcset image variants and rejects untrusted sources", () => {
  const result = discoverBloggerDraftMedia([
    '<img srcset="https://blogger.googleusercontent.com/img/a/large.jpg 2x, https://1.bp.blogspot.com/img/small.webp 1x"/>',
    '<picture><source srcset="https://blogger.googleusercontent.com/img/a/picture.avif 1x"/></picture>',
    '<img srcset="https://evil.example/not-owned.jpg 1x"/>',
  ].join(""));
  assert.deepEqual(result.imageUrls, [
    "https://blogger.googleusercontent.com/img/a/large.jpg",
    "https://1.bp.blogspot.com/img/small.webp",
    "https://blogger.googleusercontent.com/img/a/picture.avif",
  ]);
});

test("single-post synchronization rechecks current status and requests full Blogger media metadata", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger media sync route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('postUrl.searchParams.set("fetchBody","true")'));
  assert.ok(route.includes('postUrl.searchParams.set("fetchImages","true")'));
  assert.ok(route.includes("const returnedDraft=isUnpublishedBloggerDraft(post)"));
  assert.ok(route.includes('requestedStatus==="DRAFT"&&!returnedDraft'));
  assert.ok(route.includes('requestedStatus==="LIVE"&&!returnedLive'));
  assert.ok(route.includes('const publishedAt=typeof post.published==="string"?Date.parse(post.published):NaN'));
  assert.ok(route.includes('publishedAt<=Date.now()'),"scheduled future posts must not be treated as live");
  assert.ok(route.includes("},409);"));
});

test("media-source reconciliation is monotonic across overlapping stale Blogger sync runs", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  const route=worker.slice(start,end);
  assert.ok(route.includes("Number.isFinite(parsedSourceUpdatedAt)"));
  assert.ok(route.includes("new Date(parsedSourceUpdatedAt).toISOString()"));
  assert.ok(route.includes("source_updated_at>=blogger_media_sources.source_updated_at"));
  assert.ok(route.includes("source_updated_at<=?"));
  assert.ok(route.includes("&&sourceUpdatedAt!==null"));
  assert.ok(route.includes("sourceUpdatedAt,...sourceAssets.map(asset=>asset.id)"));
});

test("scheduled Blogger posts can be listed and synchronized without being mistaken for live posts", () => {
  const listStart=worker.indexOf('if(p==="/api/media/blogger-drafts"&&r.method==="GET"){');
  const syncStart=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const batchStart=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',syncStart+1);
  const listRoute=worker.slice(listStart,syncStart);
  const syncRoute=worker.slice(syncStart,batchStart);
  assert.ok(listRoute.includes('requestedStatus!=="SCHEDULED"'));
  assert.ok(listRoute.includes('api.searchParams.set("status",requestedStatus.toLowerCase())'));
  assert.ok(syncRoute.includes('requestedStatus!=="SCHEDULED"'));
  assert.ok(syncRoute.includes('requestedStatus==="SCHEDULED"&&!returnedScheduled'));
  assert.ok(syncRoute.includes('returnedStatus==="SCHEDULED"'));
  assert.ok(ui.includes('<option value="SCHEDULED">Scheduled posts</option>'));
  assert.ok(ui.includes('Synchronize selected scheduled post'));
});

test("Blogger upload sessions create an idempotent native-editor draft without sending file bytes", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-session"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger upload-session route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('api.searchParams.set("isDraft","true")'));
  assert.ok(!route.includes('api.searchParams.set("fetchBody"'));
  assert.ok(!route.includes('api.searchParams.set("fetchImages"'));
  assert.ok(route.includes('labels:[marker]'));
  assert.ok(route.includes("idempotencyKey"));
  assert.ok(route.includes("request_fingerprint"));
  assert.ok(route.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(route.includes("media_upload_jobs"));
  assert.ok(route.includes("binaryUploaded:false"));
  assert.ok(!route.includes("uploadType"));
  assert.ok(!route.includes("uploadProtocol"));
  assert.ok(!route.includes("createBloggerMultipartStream"));
  assert.ok(!route.includes("body:file"));
  assert.ok(route.includes("upstream.status===408||upstream.status===409||upstream.status===425||upstream.status===429"));
  assert.ok(worker.includes("readBoundedResponseBytes(upstream,1024*1024)"));
  assert.ok(route.includes("readBoundedResponseBytes(upstream,1024*1024)"));
  assert.ok(route.includes("contentType=upstream.headers.get"));
  assert.ok(route.includes("upstream.status===408||upstream.status===409||upstream.status===425"));
  assert.ok(ui.includes("!!mediaUploadBusyId"));
  assert.ok(orchestrator.includes('/api/media/upload-session'));
  assert.ok(ui.includes("Prepare Blogger upload draft"));
  assert.ok(ui.includes("prepareBloggerMediaUpload"));
  assert.ok(orchestrator.includes("the member uploads"));
  assert.ok(!orchestrator.includes("xhr.send"));
  assert.ok(!orchestrator.includes("arrayBuffer()"));
});

test("Blogger media attachment batches are bounded to the composer’s ten photos plus one video", () => {
  const start=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media"&&r.method==="GET"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger media batch route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('rateLimited(r,e,"blogger:media-batch",12,60,me.id)'));
  assert.ok(route.includes("items.length>11"));
  assert.ok(route.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(route.includes("item.assetId"));
  assert.ok(route.includes("WHERE id=? AND owner_id=? AND blog_id=? AND storage_provider='blogger'"));
  assert.ok(route.includes("A selected media asset is not owned by this account or Blogger blog"));
  assert.ok(route.includes("verifyBloggerMediaReference"));
  assert.ok(route.includes("verifyBloggerNativeVideoEmbed"));
  assert.ok(route.includes("return json({registered:assetIds.length,assetIds},200)"));
  assert.ok(!route.includes("INSERT INTO media_assets"),"publishing must reference an already verified asset, not register arbitrary URLs");
});

test("Blogger upload-session rate limit accommodates the composer’s ten-photo selection", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-session"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger upload-session route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('rateLimited(r,e,"blogger:media-upload-session",15,60,me.id)'));
  assert.ok(ui.includes("Up to 10 JPEG, PNG, GIF, WebP or AVIF photos"));
  assert.ok(route.includes("media_upload_jobs"));
  assert.ok(route.includes("binaryUploaded:false"));
});

test("upload reconciliation verifies Blogger-transformed media rather than assuming original byte identity", () => {
  const start=worker.indexOf("async function reconcileMediaUploadJob(");
  const end=worker.indexOf("function bloggerCommentText(",start+1);
  const helper=worker.slice(start,end);
  assert.ok(helper.includes('verifyBloggerMediaReference(candidate,kind as "image"|"video","auto",null)'));
  assert.ok(helper.includes("storedBytes=verified.bytes??null"));
  assert.ok(!helper.includes('verifyBloggerMediaReference(rawUrl,kind as "image"|"video",mime,Number(job.bytes))'));
  assert.ok(helper.includes("readBoundedResponseBytes(response,1024*1024)"), "provider response bodies must be bounded while streaming");
  assert.ok(helper.includes("provider_blog_identity_mismatch"), "a matching media URL cannot verify against another Blogger blog");
  assert.ok(helper.includes("provider_post_identity_mismatch"), "a fetched post must match the stored Blogger post ID");
  assert.ok(helper.includes("verifyBloggerNativeVideoEmbed(nativeVideoUrl.href)"), "native Blogger video players must be fetched and verified");
  assert.ok(helper.includes("candidates.urls.length!==1"), "ambiguous media must not verify an upload job");
  assert.ok(helper.includes("!Array.isArray(post.labels)||!post.labels.includes(marker)"), "the exact Testagram marker must be present before a job can be verified");
  assert.ok(worker.includes('row.error_code==="awaiting_blogger_editor_upload"?"awaiting_blogger_editor_upload"'));
});

test("draft synchronization reconciles upload sessions by post ID or lost-response marker", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  const route=worker.slice(start,end);
  assert.ok(route.includes('provider_marker IN ('));
  assert.ok(route.includes('provider_post_id=? OR provider_marker IN'));
  assert.ok(route.includes('status=?,media_asset_id=COALESCE(?,media_asset_id)'));
  assert.ok(route.includes('asset?"verified":"unknown"'));
  assert.ok(route.includes('awaiting_blogger_editor_upload'));
});

test("public Blogger-hosted media is not incorrectly gated on unfinished E2EE", () => {
  assert.ok(ui.includes("Verified public Blogger-hosted media can be attached to public Testagram posts."));
  assert.ok(ui.includes("End-to-end encrypted media remains unavailable"));
  assert.ok(!ui.includes("Media publishing remains gated until end-to-end encryption and feed decryption are integrated."));
});

test("prepared Blogger media automatically reconciles when the member returns from Blogger", () => {
  assert.ok(ui.includes("api/media/upload-status?key="));
  assert.ok(ui.includes('window.addEventListener("focus",reconcile)'));
  assert.ok(ui.includes('document.addEventListener("visibilitychange",reconcile)'));
  assert.ok(ui.includes("Blogger media file(s) verified automatically and selected for your post."));
  assert.ok(ui.includes("entry.blogId===draftBlogId"), "auto reconciliation must remain scoped to the selected Blogger blog");
  assert.ok(ui.includes('localStorage.getItem("testagram:blogger-upload-keys")'), "pending upload sessions must survive a page reload");
  assert.ok(ui.includes('localStorage.setItem("testagram:blogger-upload-keys",JSON.stringify(bloggerUploadKeys))'), "pending upload sessions must be persisted after changes");
  assert.ok(ui.includes("entry.userId===accountUser.id"), "a different signed-in account must never reconcile another account's upload keys");
  assert.ok(ui.includes("userId:accountUser.id"), "new upload sessions must retain their owner scope across reloads");
});

test("interrupted Blogger draft creation is reconciled after a bounded stale-upload lease", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){');
  const end=worker.indexOf('if(p==="/api/media/blogger-drafts"&&r.method==="GET"){',start+1);
  assert.ok(start>=0&&end>start,"upload status route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('const uploadAge=Date.parse(String(row.updated_at||""))'));
  assert.ok(route.includes('row.status==="uploading"&&(!Number.isFinite(uploadAge)||Date.now()-uploadAge>30000)'));
  assert.ok(route.includes("reconcileMediaUploadJob(e,me.id,token,row)"));
});

test("Blogger post discovery and synchronization bound provider JSON while streaming", () => {
  const listStart=worker.indexOf('if(p==="/api/media/blogger-drafts"&&r.method==="GET"){');
  const syncStart=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const batchStart=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',syncStart+1);
  const listRoute=worker.slice(listStart,syncStart);
  const syncRoute=worker.slice(syncStart,batchStart);
  assert.ok(listRoute.includes("readBoundedResponseBytes(upstream,2*1024*1024)"));
  assert.ok(syncRoute.includes("readBoundedResponseBytes(draftListResponse,2*1024*1024)"));
  assert.ok(syncRoute.includes("readBoundedResponseBytes(upstream,1024*1024)"));
  assert.ok(!listRoute.includes("await upstream.text()"));
  assert.ok(!syncRoute.includes("await draftListResponse.text()"));
  assert.ok(!syncRoute.includes("await upstream.text()"));
});

test("scheduled Blogger posts are selectable without weakening exact-page synchronization", () => {
  assert.ok(ui.includes('React.useState<"DRAFT"|"LIVE"|"SCHEDULED">("DRAFT")'));
  assert.ok(ui.includes('<option value="SCHEDULED">Scheduled posts</option>'));
  assert.ok(worker.includes("scheduled"));
  assert.ok(worker.includes("pageToken"));
  assert.ok(worker.includes('searchParams.set("view","AUTHOR")'));
  assert.ok(worker.includes("source_updated_at"));
  assert.ok(worker.includes("readBoundedResponseBytes"));
});


test("upload-session metadata validates supported types without imposing arbitrary Blogger byte ceilings", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-session"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"upload-session route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes("jpeg|png|gif|webp|avif"));
  assert.ok(route.includes("mp4|webm|ogg"));
  assert.ok(route.includes("Number.isSafeInteger(bytes)"));
  assert.ok(route.includes("bytes<1"));
  assert.ok(!route.includes("maxBytes"));
  assert.ok(!route.includes("15*1024*1024"));
  assert.ok(!route.includes("25*1024*1024"));
  assert.ok(route.includes("Number.isSafeInteger(bytes)"));
  assert.ok(route.includes("request_fingerprint"));
  assert.ok(route.includes("idempotencyKey"));
  assert.ok(route.includes("different media metadata"));
  assert.ok(route.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(route.includes("binaryUploaded:false"));
  assert.ok(ui.includes("Testagram post photo"));
  assert.ok(ui.includes("Testagram post video"));
  assert.ok(ui.includes("Only verified Blogger assets can be published."));
  assert.ok(ui.includes("Save to Blogger drafts"));
  assert.ok(ui.includes("Publish to Testagram"));
});

test("media batch verifies every Blogger reference before one metadata transaction", () => {
  const start=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media"&&r.method==="GET"){',start+1);
  assert.ok(start>=0&&end>start,"media batch route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes("items.length<1||items.length>11"));
  assert.ok(route.includes("item.assetId"));
  assert.ok(route.includes("WHERE id=? AND owner_id=? AND blog_id=? AND storage_provider='blogger'"));
  assert.ok(route.includes("verifyBloggerMediaReference"));
  assert.ok(route.includes("verifyBloggerNativeVideoEmbed"));
  assert.ok(route.includes("assetIds.push(asset.id)"));
  assert.ok(route.includes("return json({registered:assetIds.length,assetIds},200)"));
  assert.ok(!route.includes("INSERT INTO media_assets"),"media batch must not trust or register arbitrary provider URLs");
  assert.ok(!route.includes("INSERT INTO media_upload_jobs"),"media publishing must not create a fake binary upload");
});


test("publishing extracts only Blogger image, direct-video and native-video references", () => {
  const content = [
    '<p>Caption</p>',
    '<img src="https://blogger.googleusercontent.com/img/a/photo.jpg?token=one&amp;size=large" alt="photo"/>',
    '<video controls playsinline src="https://blogger.googleusercontent.com/video/a/clip.mp4"><track kind="captions" src="https://captions.example/en.vtt" srclang="en" label="English"/></video>',
    '<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen=""></iframe>',
    '<a href="https://blogger.googleusercontent.com/img/a/not-media.jpg">link</a>'
  ].join("");
  assert.deepEqual(extractBloggerMediaReferences(content), [
    {url:"https://blogger.googleusercontent.com/img/a/photo.jpg?token=one&size=large",mediaType:"image",nativeEmbed:false},
    {url:"https://blogger.googleusercontent.com/video/a/clip.mp4",mediaType:"video",nativeEmbed:false},
    {url:"https://www.blogger.com/video.g?token=abcdef1234567890",mediaType:"video",nativeEmbed:true}
  ]);
});

test("post publishing rejects unregistered or cross-blog media before calling Blogger", () => {
  const start=worker.indexOf('if(p==="/api/posts"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/quotes"&&r.method==="GET"){',start+1);
  assert.ok(start>=0&&end>start,"post publishing route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes("extractBloggerMediaReferences(b.content)"));
  assert.ok(route.includes("mediaReferences.length>11"));
  assert.ok(route.includes("FROM media_assets WHERE owner_id=? AND blog_id=? AND media_url IN"));
  assert.ok(route.includes("assets.size!==mediaReferences.length"));
  assert.ok(route.includes("verifyBloggerMediaReference(reference.url,reference.mediaType,\"auto\",null)"));
  assert.ok(route.includes("verifyBloggerNativeVideoEmbed(native.href)"));
  assert.ok(route.indexOf("extractBloggerMediaReferences(b.content)")<route.indexOf("fetch(bloggerApiUrl"));
  assert.ok(ui.includes('fetch(API_BASE+"/api/media/batch"'));
  assert.ok(ui.includes('fetch(API_BASE+"/api/posts"'));
});

test("upload reconciliation selects one image src and ignores responsive srcset variants", () => {
  const src = "https://blogger.googleusercontent.com/img/a/photo.jpg";
  const result = discoverBloggerUploadCandidates(
    '<img src="' + src + '" srcset="' + src + ' 1x, https://blogger.googleusercontent.com/img/a/photo-small.jpg 2x"/>',
    [{url: src}],
    "image",
  );
  assert.deepEqual(result, {urls:[src],truncated:false});
});

test("upload reconciliation refuses multiple independent images or videos", () => {
  const images = discoverBloggerUploadCandidates([
    '<img src="https://blogger.googleusercontent.com/img/a/one.jpg"/>',
    '<img src="https://blogger.googleusercontent.com/img/a/two.jpg"/>',
  ].join(""), [], "image");
  assert.equal(images.urls.length, 2);
  const videos = discoverBloggerUploadCandidates([
    '<video src="https://blogger.googleusercontent.com/video/a/one.mp4"></video>',
    '<video src="https://blogger.googleusercontent.com/video/a/two.mp4"></video>',
  ].join(""), [], "video");
  assert.equal(videos.urls.length, 2);
});

test("upload reconciliation recognizes one native Blogger video and rejects truncated content", () => {
  const native = "https://www.blogger.com/video.g?token=abcdef1234567890";
  assert.deepEqual(
    discoverBloggerUploadCandidates('<iframe src="' + native + '"></iframe>', [], "video"),
    {urls:[native],truncated:false},
  );
  assert.deepEqual(
    discoverBloggerUploadCandidates("x".repeat(1_000_001), [], "image"),
    {urls:[],truncated:true},
  );
});

test("upload job reconciliation refuses ambiguous media and verifies native video playback", () => {
  const start=worker.indexOf("async function reconcileMediaUploadJob(");
  const end=worker.indexOf("function bloggerCommentText(",start+1);
  assert.ok(start>=0&&end>start);
  const helper=worker.slice(start,end);
  assert.ok(helper.includes("discoverBloggerUploadCandidates"));
  assert.ok(helper.includes("candidates.urls.length!==1"));
  assert.ok(helper.includes("provider_media_ambiguous"));
  assert.ok(helper.includes("verifyBloggerNativeVideoEmbed(nativeVideoUrl.href)"));
});

test("draft-sync only verifies a pending upload job against its unique exact Blogger media URL", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start);
  const route=worker.slice(start,end);
  assert.ok(route.includes("discoverBloggerUploadCandidates(String(post.content||\"\")"));
  assert.ok(route.includes("candidates.urls.length===1"));
  assert.ok(route.includes("item.media_url===candidateUrl"));
  assert.ok(route.includes("provider_media_ambiguous"));
});
