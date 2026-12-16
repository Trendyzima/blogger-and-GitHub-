import { getBloggerMediaIdempotencyKey, rotateBloggerMediaIdempotencyKeyFromMetadata, validateLocalFile, normalizeBloggerImageFile, hasAnimatedContainerSignature } from "../src/media-upload-orchestrator.ts";
import { isMediaUploadReconciliationDue, MEDIA_UPLOAD_RECONCILIATION_INTERVAL_MS } from "../worker/blogger-mail2blogger.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
for (const type of ["image/jpeg","image/png","image/gif","image/webp","image/avif"]) {
  assert.equal(validateLocalFile(new File([new Uint8Array([1])],"photo",{type})),"image",type);
}
assert.throws(()=>validateLocalFile(new File([new Uint8Array([1])],"photo.heic",{type:"image/heic"})),/JPEG, PNG, GIF, WebP or AVIF/);
const animatedWebp = new Uint8Array(32); animatedWebp.set([0x41,0x4e,0x49,0x4d],16);
assert.equal(hasAnimatedContainerSignature({type:"image/webp"},animatedWebp),true);
const animatedAvif = new Uint8Array(32); animatedAvif.set([0x61,0x76,0x69,0x73],8);
assert.equal(hasAnimatedContainerSignature({type:"image/avif"},animatedAvif),true);
assert.equal(hasAnimatedContainerSignature({type:"image/avif"},new Uint8Array(32)),false);
const originalBitmap = globalThis.createImageBitmap;
const originalDocument = globalThis.document;
try {
  globalThis.createImageBitmap = async () => ({width:2400,height:1600,close(){}});
  globalThis.document = {createElement(){return {width:0,height:0,getContext(){return {fillStyle:"",fillRect(){},drawImage(){}}},toBlob(callback,type){callback(new Blob([new Uint8Array(128)],{type}))}}}};
  const converted = await normalizeBloggerImageFile(new File([new Uint8Array([1,2,3])],"camera.webp",{type:"image/webp",lastModified:7}),"Testagram post photo");
  assert.equal(converted.type,"image/jpeg");
  assert.equal(converted.name,"camera.jpg");
  assert.equal(converted.lastModified,7);
  const preserved = new File([new Uint8Array([1,2,3])],"animation.gif",{type:"image/gif"});
  assert.equal(await normalizeBloggerImageFile(preserved,"Testagram post photo"),preserved);
  await assert.rejects(()=>normalizeBloggerImageFile(new File([animatedWebp],"motion.webp",{type:"image/webp"}),"Testagram post photo"),/Animated WebP\/AVIF/);
} finally {
  if (originalBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = originalBitmap;
  if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument;
}

const worker=read("../worker/index.ts");
const orchestrator=read("../src/media-upload-orchestrator.ts");
const picker=read("../src/BloggerMediaPicker.tsx");
const avatar=read("../src/ProfileAvatarUpload.tsx");
const main=read("../src/main.tsx");
const marketplace=read("../src/marketplace.tsx");
const libraryUploader=read("../src/BloggerMediaLibraryUploader.tsx");
const directMessages=read("../src/direct-messages.tsx");
assert.match(orchestrator,/prepareBloggerMediaUpload/);
assert.match(orchestrator,/verifyBloggerMediaUpload/);
assert.match(orchestrator,/\/api\/media\/upload"/);
assert.match(orchestrator,/\/api\/media\/upload-session/);
assert.match(orchestrator,/\/api\/media\/draft-sync/);
assert.match(orchestrator,/\/api\/media\/upload-status\?key=/);
assert.match(orchestrator,/deliveryMode: "mail2blogger"/);
assert.match(orchestrator,/deliveryMode: "blogger_editor"/);
assert.match(orchestrator,/prepareBloggerEditorImageUpload/);
assert.match(orchestrator,/directEligible/);
assert.match(orchestrator,/\[412, 415, 503\]\.includes\(response\.status\)/);
assert.match(orchestrator,/Continuing in your own Blogger editor/);

// The distinct videoUploadPath assertions below enforce the metadata-only native-editor handoff.
// Images intentionally transfer bytes to the authenticated Worker as multipart FormData.
const imageUploadStart=orchestrator.indexOf('if (mediaType === "image") {');
const videoUploadStart=orchestrator.indexOf('const createSession = () => fetch(base + "/api/media/upload-session"');
assert.ok(imageUploadStart>=0&&videoUploadStart>imageUploadStart,"image and video upload paths must remain distinct");
const imageUploadPath=orchestrator.slice(imageUploadStart,videoUploadStart);
assert.match(imageUploadPath,/form\.set\("file",\s*uploadFile,\s*uploadFile\.name\)/);
assert.match(imageUploadPath,/postBloggerImageForm\(base \+ "\/api\/media\/upload",\\s*form,\\s*options\.onProgress\)/);
assert.match(orchestrator,/xhr\.upload\.onprogress/);
assert.match(orchestrator,/xhr\.send\(form\)/);
assert.doesNotMatch(orchestrator,/xhr\.send\(file/);
// Videos use a metadata-only draft/session handoff to Blogger's native editor.
const videoUploadPath=orchestrator.slice(videoUploadStart,orchestrator.indexOf("let response = await createSession()",videoUploadStart));
assert.match(videoUploadPath,/body:\s*JSON\.stringify/);
assert.match(videoUploadPath,/filename:\s*options\.file\.name/);
assert.match(videoUploadPath,/bytes:\s*options\.file\.size/);
assert.doesNotMatch(videoUploadPath,/form\.set\("file"/);
assert.match(orchestrator,/owned, verified Blogger-hosted asset/);
assert.match(orchestrator,/rotateBloggerMediaIdempotencyKeyFromMetadata/);
assert.doesNotMatch(orchestrator,/xhr\.send\(file|arrayBuffer\(\)|readAsDataURL|btoa\(/);
const uploadStart=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
const uploadEnd=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){',uploadStart);
assert.ok(uploadStart>=0&&uploadEnd>uploadStart);
const uploadRoute=worker.slice(uploadStart,uploadEnd);
assert.match(uploadRoute,/buildMail2BloggerMimeMessage/);
assert.match(uploadRoute,/gmail\.googleapis\.com\/upload\/gmail\/v1\/users\/me\/messages\/send\?uploadType=media/);
assert.match(uploadRoute,/emailAccepted:true/);
assert.match(uploadRoute,/readBoundedRequestBody/);
assert.match(uploadRoute,/MAIL2BLOGGER_IMAGE_MAX_BYTES/);
assert.doesNotMatch(uploadRoute,/blogger\.googleapis\.com\/upload/);
assert.match(worker,/encrypted_email_address/);
assert.match(worker,/encrypted_refresh_token/);
assert.match(worker,/gmail\.send/);
assert.match(avatar,/BloggerMediaPicker/);
assert.match(avatar,/ownerId=\{ownerId\}/);
assert.match(main,/purpose="Threaded reply attachment"/);
assert.match(main,/purpose="Threaded reply video"/);
assert.match(main,/purpose="Page square logo"/);
assert.match(main,/purpose="Page cover image"/);
assert.match(main,/purpose="Profile cover image"/);
assert.match(main,/purpose=\{mediaKind==="image"\?"Media library photo":"Media library video"\}/);
assert.match(main,/purpose="Testagram post photos" mediaType="image"/);
 assert.match(main,/purpose="Testagram post video" mediaType="video"/);
assert.ok(main.includes("assetId:asset.id"));
assert.match(main,/Only verified Blogger assets can be published/);
assert.match(main,/BloggerMail2BloggerSettings/);
assert.match(main,/ownerId=\{accountUser\?\.id\|\|""\}/);
assert.match(worker,/A selected media asset is not owned by this account or Blogger blog/);
assert.match(worker,/Direct Blogger URL registration is disabled/);
assert.match(worker,/Public Blogger media cannot be attached to private community discussions/);
assert.match(worker,/avatarMediaAssetId\?:string;coverMediaAssetId\?:string/);
assert.match(picker,/writePending\(result,purpose,ownerId\)/);
assert.match(picker,/readPending\(ownerId,blogId,purpose,mediaType\)/);
assert.match(picker,/autoVerifyKey\.current/);
assert.match(marketplace,/BloggerMediaPicker/,"Marketplace product media must use the shared Blogger picker");
assert.match(libraryUploader,/prepareBloggerMediaUpload/,"the media library must delegate to the shared upload orchestrator");
assert.match(main,/purpose="Community discussion photo"/,"public community media must use the shared picker");
assert.match(main,/purpose="Community discussion video"/,"community video must use the shared picker");
for(const forbidden of ["MessageMedia","mediaPickerOpen","selectedMediaIds","mediaAssetIds","dm-media-picker"]){
  assert.equal(directMessages.includes(forbidden),false,"private messages must not expose an unencrypted media upload path: "+forbidden);
}
assert.match(worker,/Public Blogger media cannot be attached to private community discussions/);
assert.match(worker,/Direct Blogger URL registration is disabled/);

console.log("Shared Blogger image-ingestion and editor-video orchestration contract passed.");

const retryFile={name:"avatar.jpg",size:100,lastModified:1,type:"image/jpeg"};
const firstRetryKey=getBloggerMediaIdempotencyKey(retryFile,"123456789","avatar");
assert.equal(getBloggerMediaIdempotencyKey(retryFile,"123456789","avatar"),firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey(retryFile,"987654321","avatar"),firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey(retryFile,"123456789","reply"),firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey({},"123456789","avatar"),firstRetryKey);
const rotated=rotateBloggerMediaIdempotencyKeyFromMetadata(retryFile,"123456789","avatar");
assert.match(rotated,/^tg_[A-Za-z0-9_-]{24,64}$/);
assert.notEqual(rotated,firstRetryKey);

 
const reconcileNow=Date.parse("2026-12-13T08:00:00.000Z");
assert.equal(MEDIA_UPLOAD_RECONCILIATION_INTERVAL_MS,10_000);
assert.equal(isMediaUploadReconciliationDue("2026-12-13T07:59:50.001Z",reconcileNow),false,"provider scans must be throttled inside the 10-second cooldown");
assert.equal(isMediaUploadReconciliationDue("2026-12-13T07:59:50.000Z",reconcileNow),true,"provider scans become eligible at the cooldown boundary");
assert.equal(isMediaUploadReconciliationDue("not-a-timestamp",reconcileNow),true,"invalid legacy timestamps must not strand an upload");
assert.equal(isMediaUploadReconciliationDue("2026-12-13T08:00:01.000Z",reconcileNow),false,"future timestamps must remain inside cooldown");
assert.ok(worker.includes("isMediaUploadReconciliationDue(row.updated_at)"));
assert.ok(worker.includes("UPDATE media_upload_jobs SET updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND status='unknown'"));

assert.ok(worker.includes('row.status==="unknown"&&isMediaUploadReconciliationDue(row.updated_at)'),"all Blogger upload types must share a provider reconciliation cooldown");
assert.ok(worker.includes('retryable:existing.status==="failed"'),"terminal failed video sessions must expose a safe retry signal");
assert.ok(orchestrator.includes('if (response.status === 409 && data.retryable === true)'),"video uploader must rotate its key only after a terminally failed session");
