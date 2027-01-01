import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discoverBloggerDraftMedia, discoverBloggerUploadCandidates } from "../worker/blogger-media-bridge.ts";
import { extractBloggerNativeVideoEmbedUrl } from "../worker/blogger-media.ts";
import { extractBloggerMediaReferences } from "../worker/publishing.ts";

const worker = readFileSync("worker/index.ts", "utf8");
const access = readFileSync("worker/blogger-access.ts", "utf8");
const ui = readFileSync("src/main.tsx", "utf8");
const orchestrator = readFileSync("src/media-upload-orchestrator.ts", "utf8");
const styles = readFileSync("src/quality-polish.css", "utf8");
const picker = readFileSync("src/BloggerMediaPicker.tsx", "utf8");

test("discovers Blogger native video player embeds from a saved Blogger draft", () => {
  const result = discoverBloggerDraftMedia('<iframe width="320" height="266" src="https://www.blogger.com/video.g?token=abcdef1234567890" allowfullscreen=""></iframe>');
  assert.deepEqual(result.nativeVideoEmbedUrls, ["https://www.blogger.com/video.g?token=abcdef1234567890"]);
  assert.deepEqual(result.directVideoUrls, []);
  assert.deepEqual(result.imageUrls, []);
});

test("extracts Blogger native player tokens from iframe and nested object markup without requiring a nonstandard origin parameter", () => {
  const token="abcdef1234567890";
  const iframe=extractBloggerNativeVideoEmbedUrl('<iframe class="b-hbp-video" src="https://www.blogger.com/video.g?token='+token+'"></iframe>',"creator.blogspot.com");
  assert.equal(iframe?.searchParams.get("token"),token);
  assert.equal(iframe?.searchParams.has("origin"),false);
  const protocolRelative=extractBloggerNativeVideoEmbedUrl('<iframe src="//www.blogger.com/video.g?token='+token+'"></iframe>',"creator.blogspot.com");
  assert.equal(protocolRelative?.protocol,"https:");
  const object=extractBloggerNativeVideoEmbedUrl('<object class="BLOG_video_class" data="https://invalid.example/player"><param name="flashvars" value="autoplay=0"><param name="movie" value="https://www.blogger.com/video.g?token='+token+'&amp;origin=creator.blogspot.com"></object>',"creator.blogspot.com");
  assert.equal(object?.searchParams.get("token"),token);
  assert.equal(object?.searchParams.get("origin"),"creator.blogspot.com");
  assert.equal(extractBloggerNativeVideoEmbedUrl('<iframe src="https://www.blogger.com/video.g?token='+token+'&origin=other.blogspot.com"></iframe>',"creator.blogspot.com"),null);
  assert.equal(extractBloggerNativeVideoEmbedUrl('<iframe src="https://evil.example/video.g?token='+token+'"></iframe>',"creator.blogspot.com"),null);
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
  assert.ok(worker.includes("verificationMode:nativeVideoUrl?\"blogger-native-video-embed\""));
  assert.ok(worker.includes('draftListUrl.searchParams.set("status",requestedStatus.toLowerCase())'));
  assert.ok(worker.includes('requestedStatus!=="DRAFT"&&requestedStatus!=="LIVE"&&requestedStatus!=="SCHEDULED"'));
  assert.ok(worker.includes('body?.status===undefined?"DRAFT":String(body.status).toUpperCase()'));
  assert.ok(worker.includes('api.searchParams.set("status",requestedStatus.toLowerCase())'));
  assert.ok(worker.includes('api.searchParams.set("orderBy","updated")'));
  assert.ok(worker.includes("selected post is not in the selected Blogger post page"));
  assert.ok(worker.includes('String(post.blog?.id||"")!==blogId'),"the fetched Blogger post must belong to the selected connected blog");
  assert.ok(worker.includes('postUrl.searchParams.set("view","AUTHOR")'));
  assert.ok(worker.includes("sourceSyncComplete=failedImageCount===0&&failedVideoCount===0"));
  assert.ok(worker.includes("blogger_media_sources"));
  assert.ok(ui.includes('value={bloggerPostStatus}'));
  assert.ok(ui.includes('<option value="LIVE">Published posts</option>'));
  assert.ok(worker.includes("draftListUrl.searchParams.set(\"pageToken\",draftPageToken)"));
});

test("video draft identity is persisted before media upload so the creator can open the exact Blogger editor", () => {
  const start=worker.indexOf("async function reconcileMediaUploadJob(");
  const end=worker.indexOf("async function reconcileMail2BloggerUploadJob(",start+1);
  assert.ok(start>=0&&end>start);
  const helper=worker.slice(start,end);
  const persist=helper.indexOf("SET provider_post_id=?,status='unknown',error_code='awaiting_blogger_editor_upload'");
  const discover=helper.indexOf("discoverBloggerUploadCandidates(");
  assert.ok(persist>=0&&discover>persist,"save the verified draft identity before searching for uploaded media");
  assert.ok(helper.includes('return {uploadStatus:"awaiting_blogger_editor_upload",postId:confirmedPostId,reason:candidates.urls.length?"provider_media_ambiguous":"provider_media_not_found"}'));
  assert.ok(orchestrator.includes('"/api/media/upload-status?key=" + encodeURIComponent(key)'));
  assert.ok(orchestrator.includes("Blogger has not exposed the exact draft ID yet"));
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

test("shared composer sends images through Mail2Blogger and keeps videos editor-mediated",()=>{
 assert.ok(ui.includes("BloggerMediaPicker"));
 assert.ok(picker.includes("Local preview only — not uploaded"));
 assert.ok(picker.includes("Upload image to Blogger"));
 assert.ok(picker.includes("Prepare Blogger video draft"));
 assert.ok(picker.includes("Image sent through Blogger's official email-post feature"));
 assert.ok(picker.includes("Open Blogger separately"));
 assert.ok(picker.includes("writePending(result,purpose,ownerId)"));
 assert.ok(picker.includes("readPending(ownerId,blogId,purpose,mediaType)"));
 assert.ok(orchestrator.includes('/api/media/upload'));
 assert.ok(orchestrator.includes('/api/media/upload-session'));
 assert.ok(orchestrator.includes('/api/media/upload-status?key='));
 assert.ok(orchestrator.includes('deliveryMode: "mail2blogger"'));
 assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
 assert.ok(worker.includes("buildMail2BloggerMimeMessage"));
 assert.ok(worker.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
 assert.ok(worker.includes("Direct Blogger URL registration is disabled"));
 assert.ok(!ui.includes("xhr.send(item.file)"));
 assert.ok(!picker.includes("FormData"));
 assert.ok(ui.includes("Publish to Testagram"));
 assert.ok(!ui.includes("Register an existing HTTPS Blogger-hosted media URL here"));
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

test("Blogger media listing and synchronization refresh an invalid cached OAuth token once", () => {
  const helperStart=worker.indexOf("async function fetchBloggerApiForUser(");
  const helperEnd=worker.indexOf("async function mail2bloggerAccessToken(",helperStart);
  assert.ok(helperStart>=0&&helperEnd>helperStart,"authenticated Blogger API helper must exist");
  const helper=worker.slice(helperStart,helperEnd);
  assert.match(helper,/retryBloggerRequestAfterUnauthorized/,"authenticated Blogger reads must use the tested one-retry helper");
  assert.match(helper,/bloggerTokenCache\.get\(userId\)\?\.value===token/,"only evict the exact rejected cached token");
  assert.match(helper,/bloggerTokenCache\.delete\(userId\)/);
  assert.match(helper,/return await accessToken\(userId,e\)/,"existing grants must refresh through the identity-bound token provider");
  assert.match(access,/if \(response\.status !== 401\) return \{ response, token: initialToken \}/,"only HTTP 401 may trigger token refresh");
  assert.match(access,/await response\.body\?\.cancel\(\)/,"discard the rejected response before retrying");
  assert.match(access,/const token = await refresh\(\)/);
  assert.match(access,/response = await request\(token\)/,"make at most one retry");
  const listStart=worker.indexOf('if(p==="/api/media/blogger-drafts"&&r.method==="GET"){');
  const listEnd=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){',listStart);
  assert.ok(worker.slice(listStart,listEnd).includes("fetchBloggerApiForUser(api,me.id,e)"));
  const syncStart=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const syncEnd=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',syncStart);
  const sync=worker.slice(syncStart,syncEnd);
  assert.ok(sync.includes("fetchBloggerApiForUser(draftListUrl,me.id,e,token)"));
  assert.ok(sync.includes("fetchBloggerApiForUser(postUrl,me.id,e,token)"));
  assert.ok(sync.includes("upstreamStatus:draftListResponse.status"));
  assert.ok(worker.includes("async function bloggerApiFailureHint(response:Response):Promise<string>"),"Google Blogger API failures must expose a safe diagnostic hint");
  assert.ok(worker.includes('stage:"blogger_posts_list"'),"post discovery failures must identify their stage");
  assert.ok(worker.includes('stage:"blogger_post_list_verification"'),"sync list failures must identify their stage");
  assert.ok(worker.includes('stage:"blogger_post_fetch"'),"single-post fetch failures must identify their stage");
  assert.ok(worker.includes('Google HTTP "+response.status'),"diagnostics must preserve the upstream HTTP status");
  assert.ok(worker.includes("error?.errors?.[0]?.reason"),"diagnostics should expose a sanitized Google error reason when available");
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

test("single-post synchronization uses supported Blogger get parameters and rechecks current status", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger media sync route must exist");
  const route=worker.slice(start,end);
  const getStart=route.indexOf("const postUrl=bloggerApiUrl(");
  const getEnd=route.indexOf("let upstream:Response",getStart);
  const postGet=route.slice(getStart,getEnd);
  assert.ok(postGet.includes('postUrl.searchParams.set("view","AUTHOR")'));
  assert.doesNotMatch(postGet,/fetchBody|fetchImages/,"posts.get does not accept posts.list-only query parameters");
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
  assert.ok(picker.includes("aria-busy={busy}"));
  assert.ok(ui.includes("disabled={publishBusy"));
  assert.ok(orchestrator.includes('/api/media/upload-session'));
  assert.ok(picker.includes("Upload image to Blogger"));
  assert.ok(picker.includes("prepareBloggerMediaUpload"));
  assert.ok(orchestrator.includes("metadata only"));
  assert.ok(orchestrator.includes("Blogger's native editor"));
  assert.ok(!orchestrator.includes("xhr.send(file")); // Blogger video bytes remain editor-mediated; multipart XHR is only for photo uploads.
 assert.ok(orchestrator.includes("getBloggerMediaIdempotencyKey"));
 assert.ok(orchestrator.includes("rotateBloggerMediaIdempotencyKeyFromMetadata"));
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

test("video draft-session rate limit is separate from direct image ingestion", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-session"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"Blogger upload-session route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes('rateLimited(r,e,"blogger:media-upload-session",15,60,me.id)'));
  assert.ok(ui.includes("Up to 10 JPEG, PNG, GIF, WebP or AVIF photos")||picker.includes("image/jpeg,image/png,image/gif,image/webp,image/avif"));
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

test("pending Mail2Blogger images and video drafts recover across reload without duplicate sends",()=>{
 assert.ok(orchestrator.includes("/api/media/upload-status?key="));
 assert.ok(picker.includes("testagram:blogger-media-pending:v1:"));
 assert.ok(picker.includes("localStorage.getItem"));
 assert.ok(picker.includes("localStorage.setItem"));
 assert.ok(picker.includes("localStorage.removeItem"));
 assert.ok(picker.includes("ownerId"));
 assert.ok(picker.includes("readPending(ownerId,blogId,purpose,mediaType)"));
 assert.ok(picker.includes("writePending(result,purpose,ownerId)"));
 assert.ok(picker.includes("autoVerifyKey.current"));
 assert.ok(worker.includes("request_fingerprint"),"the server, not the browser, owns the request fingerprint");
 assert.ok(orchestrator.includes("getBloggerMediaIdempotencyKey"),"the browser persists a scoped idempotency key without hashing or transferring file bytes");
 assert.ok(orchestrator.includes("rotateBloggerMediaIdempotencyKeyFromMetadata"));
 assert.ok(!picker.includes("JSON.stringify(pending)"),"pending metadata is persisted without local file bytes");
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


test("upload-session backend validation matches the unchanged Media Studio file picker", () => {
  const start=worker.indexOf('if(p==="/api/media/upload-session"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start,"upload-session route must exist");
  const route=worker.slice(start,end);
  assert.ok(route.includes("jpeg|png|gif|webp|avif"));
  assert.ok(route.includes("mp4|webm|ogg"));
  assert.ok(route.includes('const maxBytes=mediaKind==="image"?15*1024*1024:Number.MAX_SAFE_INTEGER;'));
  assert.ok(route.includes("bytes>maxBytes"));
  assert.ok(route.includes("Number.MAX_SAFE_INTEGER"),"video draft metadata must not inherit an arbitrary Testagram byte ceiling");
  assert.ok(!picker.includes("VIDEO_LIMIT"));
  assert.ok(!picker.includes("25*1024*1024"));
  assert.ok(route.includes("Number.isSafeInteger(bytes)"));
  assert.ok(route.includes("request_fingerprint"));
  assert.ok(route.includes("idempotencyKey"));
  assert.ok(route.includes("different media metadata"));
  assert.ok(route.includes("connected_blogs WHERE blog_id=? AND user_id=?"));
  assert.ok(route.includes("binaryUploaded:false"));
  assert.ok(picker.includes("image/jpeg,image/png,image/gif"));
  assert.ok(orchestrator.includes('/api/media/upload'));
  assert.ok(picker.includes("12*1024*1024"));
  assert.ok(picker.includes("Prepare Blogger video draft"));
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
  assert.ok(route.includes("publishBloggerViaVps(e"),"validated posts must use the hybrid VPS publishing relay");
  assert.ok(route.indexOf("extractBloggerMediaReferences(b.content)")<route.indexOf("publishBloggerViaVps(e"));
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

test("draft-sync reconciles a guided carousel session from a verified asset of its declared media kind", () => {
  const start=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
  const end=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',start+1);
  assert.ok(start>=0&&end>start);
  const route=worker.slice(start,end);
  assert.ok(route.includes("discoverBloggerUploadCandidates(String(post.content||\"\")"));
  assert.ok(route.includes("candidates.urls.find(url=>sourceAssets.some"));
  assert.ok(route.includes("item.media_url===url&&item.mime_type.startsWith(mediaKind+\"/\")"));
  assert.ok(route.includes("at least one verified asset of its declared media kind"));
  assert.ok(!route.includes("provider_media_ambiguous"));
});

test("composer locks media selection and modal dismissal while a publish transaction is running",()=>{
 const composer=ui.slice(ui.indexOf('{composerOpen&&<div className="modal-backdrop"'));
 assert.ok(composer.includes("!publishBusy)setComposerOpen(false)"),"outside-click dismissal must not interrupt publishing");
 assert.ok(composer.includes('disabled={publishBusy} aria-label="Close composer"'),"close button must be disabled during publishing");
 assert.ok(composer.includes('<input type="file" disabled={publishBusy}'),"file selection must be locked during publishing");
 assert.ok(composer.includes("if(!publishBusy)addLocalMedia(e.dataTransfer.files)"),"drop uploads must be locked during publishing");
 assert.ok(composer.includes("disabled={publishBusy}>Remove all"),"bulk removal must be locked during publishing");
 assert.ok(ui.includes("if(!publishBusy)setComposerOpen(false)"),"Escape must not dismiss an active publish transaction");
 assert.ok(composer.includes("onClick={()=>void publishPost(true)} disabled={publishBusy||!!mediaUploadBusyId"),"draft publication must wait for media upload preparation");
 assert.ok(composer.includes("className=\"publish-btn\" onClick={()=>void publishPost()} disabled={publishBusy||!!mediaUploadBusyId"),"post publication must wait for media upload preparation");
 assert.ok(composer.includes("||publishBusy} onClick={async()=>{"),"per-file upload actions must not race the post transaction");
});

test("composer sends device videos through the Blogger editor and preserves exact draft recovery",()=>{
 assert.match(ui,/deliveryMode:prepared\.deliveryMode/);
 assert.match(ui,/postId:prepared\.postId/);
 assert.match(ui,/editUrl:prepared\.editUrl/);
 assert.match(ui,/filename:item\.file\.name/);
 assert.ok(ui.includes("BloggerMediaPicker"),"device video bytes must use the shared Blogger media picker");
 assert.ok(ui.includes('purpose="Testagram post video" mediaType="video"'),"video selection must enter the same Blogger editor handoff");
 assert.ok(!ui.includes("YouTubeVideoUploader"),"Testagram video upload must not depend on YouTube");
 assert.ok(ui.includes("Uploads awaiting Blogger"),"pending uploads must remain visible after the local file preview is removed");
 assert.ok(ui.includes("Open exact Blogger draft"),"the saved video draft must be reachable without searching Blogger manually");
 assert.ok(ui.includes('entry.editUrl==="https://www.blogger.com/blog/post/edit/"+encodeURIComponent(entry.blogId)+"/"+encodeURIComponent(entry.postId)'),"recovery links must match the saved Blogger blog and post IDs exactly");
});

test("Mail2Blogger reconciliation has one exact-provider-post fast path",()=>{
 const start=worker.indexOf("async function reconcileMail2BloggerUploadJob(");
 const end=worker.indexOf("function bloggerCommentText(",start+1);
 assert.ok(start>=0&&end>start,"Mail2Blogger reconciliation helper must exist");
 const helper=worker.slice(start,end);
 assert.equal((helper.match(/if\(job\.provider_post_id\)/g)||[]).length,1,"a known Blogger post ID must take exactly one fast path");
 assert.ok(helper.includes("reconcileMediaUploadJob(e,userId,token,job)"),"known Blogger post IDs must reuse the shared exact-post verifier");
});


test("Blogger OAuth binds the external account to the signed-in member and pins an existing verified link",()=>{
 const start=worker.indexOf('if(p==="/auth/blogger/start"){');
 const startEnd=worker.indexOf('if(p==="/auth/blogger/mail2blogger/start"){',start);
 const startRoute=worker.slice(start,startEnd);
 assert.match(startRoute,/prompt:"select_account consent"/,"users can deliberately choose the Google account that owns their Blogger blog");
 const callback=worker.slice(worker.indexOf('const bloggerCookie=getCookie(r,"flixnet_blogger_oauth")'),worker.indexOf('if(p==="/auth/youtube/start"'));
 assert.ok(callback.includes("identity.sub"),"the selected Google identity must be verified");
 assert.ok(callback.includes("expectedUserId!==me.id"),"the OAuth state must remain bound to the signed-in Testagram member");
 assert.ok(!callback.includes("isSameVerifiedGoogleIdentity"),"the linked Blogger account may differ from Testagram sign-in");
 assert.ok(callback.includes("existingBloggerLink?.encrypted_refresh_token&&existingBloggerLink.google_identity_verified_at&&existingBloggerLink.google_sub&&existingBloggerLink.google_sub!==identity.sub"),"an existing verified Blogger grant must not be silently replaced by a different Google account");
 assert.ok(callback.includes('grantedScopes.includes("https://www.googleapis.com/auth/blogger")'),"the granted Blogger scope must be verified before saving");
 assert.ok(callback.includes("if(!refreshToken)"),"offline access must be available before declaring a durable connection");
 assert.ok(callback.includes("google_email"),"the connected Google account identity must be saved for clear user feedback");
 assert.ok(callback.includes("bloggerTokenCache.delete(me.id)"),"relinking must invalidate the previous Blogger account access-token cache");
});
test("Blogger account identity is returned to the signed-in member settings",()=>{
 const start=worker.indexOf('if(p==="/api/me")');
 const end=worker.indexOf('if(p==="/api/videos/sync"',start);
 const route=worker.slice(start,end);
 assert.ok(route.includes("googleEmail:"),"settings must identify the Google account that owns the connected Blogger blogs");
});


test("Blogger connection settings explain external account ownership and next steps",()=>{
 const connectionUi=readFileSync("src/BloggerConnectionSettings.tsx","utf8");
 assert.ok(connectionUi.includes("can be different from your Testagram sign-in") && connectionUi.includes("owns your Blogger blogs"),"the linked Blogger identity must be clear and independent from Testagram sign-in");
 assert.ok(connectionUi.includes("Continue with Google to connect Blogger"));
 assert.ok(connectionUi.includes("Check my existing Blogger blogs"));
 assert.ok(connectionUi.indexOf('status.status==="discovering"?') < connectionUi.indexOf(':status.status==="blogger_setup_required"?') && !connectionUi.includes("Create a Blogger blog") && connectionUi.includes("Check Blogger for existing blogs"),"existing-blog recovery must be available without prompting duplicate blog creation");
 assert.ok(connectionUi.includes("googleEmail"),"show only the verified Google account that owns the Blogger authorization");
 assert.ok(connectionUi.includes("Refresh my Blogger blogs"));
 assert.ok(connectionUi.includes("Choose the Google account that owns the Blogger blogs you want to connect."));
});


test("Blogger linked Google identity migration preserves legacy account ownership",()=>{
 const migration=readFileSync("worker/migrations/20261213_blogger_connected_google_identity.sql","utf8");
 assert.match(migration,/ADD COLUMN google_sub TEXT/);
 assert.match(migration,/ADD COLUMN google_email TEXT/);
 assert.match(migration,/SELECT google_sub FROM users WHERE users\.id=blogger_onboarding\.user_id/);
 assert.match(migration,/SELECT email FROM users WHERE users\.id=blogger_onboarding\.user_id/);
 assert.match(migration,/EXISTS\(SELECT 1 FROM oauth_credentials/);
});


test("Blogger publishing instructions distinguish linked Blogger ownership from Testagram sign-in",()=>{
 assert.ok(ui.includes("Use the Google account that owns the selected Blogger blog."));
 
});


test("manual Worker release applies and verifies Blogger linked identity schema",()=>{
 const release=readFileSync(".github/workflows/deploy-worker.yml","utf8");
 const onboarding=release.indexOf("20261209_google_login_blogger_onboarding.sql");
 const identity=release.indexOf("20261213_blogger_connected_google_identity.sql");
 const deploy=release.indexOf("npx wrangler deploy");
 assert.ok(onboarding>=0&&identity>onboarding,"identity columns must be applied after the base Blogger onboarding table exists");
 assert.ok(deploy>identity,"the Worker must not deploy before the new D1 columns are verified");
 assert.ok(release.includes("SELECT google_sub,google_email FROM blogger_onboarding LIMIT 0"),"release must verify both new columns");
});


test("Blogger connection permits an independently linked account while keeping OAuth session-bound",()=>{
 const settings=readFileSync("src/BloggerConnectionSettings.tsx","utf8");
 assert.ok(settings.includes("can be different from your Testagram sign-in"));
 assert.ok(!settings.includes("separateGoogleAccountAvailable"));
 assert.ok(!ui.includes("bloggerAccountSelectionAvailable"));
 assert.ok(worker.includes("expectedUserId!==me.id"));
 assert.ok(worker.includes("verifyGoogleIdToken(tok.id_token,oauthClientId(e))"));
});
