import { getBloggerMediaIdempotencyKey, rotateBloggerMediaIdempotencyKey } from "../src/media-upload-orchestrator.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const worker = read("../worker/index.ts");
const orchestrator = read("../src/media-upload-orchestrator.ts");
const avatar = read("../src/ProfileAvatarUpload.tsx");
const main = read("../src/main.tsx");
assert.match(orchestrator, /prepareBloggerMediaUpload/);
assert.match(orchestrator, /verifyBloggerMediaUpload/);
assert.match(orchestrator, /\/api\/media\/upload-session/);
assert.match(orchestrator, /\/api\/media\/draft-sync/);
assert.match(orchestrator, /\/api\/media\/upload-status\?key=/);
assert.match(orchestrator, /Blogger's editor/);
assert.match(orchestrator, /Mail2Blogger/);
assert.match(orchestrator, /owned, verified Blogger-hosted asset/);
assert.doesNotMatch(orchestrator, /xhr\.send|arrayBuffer\(\)|readAsDataURL|btoa\(/);
const uploadStart = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
const uploadEnd = worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){', uploadStart);
assert.ok(uploadStart >= 0 && uploadEnd > uploadStart);
const uploadRoute = worker.slice(uploadStart, uploadEnd);
assert.match(uploadRoute, /buildMail2BloggerMimeMessage/);
assert.match(uploadRoute, /ingestion_method/);
assert.match(uploadRoute, /normalizeMail2BloggerAddress/);
assert.match(uploadRoute, /gmail\.googleapis\.com\/upload\/gmail\/v1\/users\/me\/messages\/send\?uploadType=media/);
assert.match(uploadRoute, /content-type":"message\/rfc822/);
assert.doesNotMatch(uploadRoute, /blogger\.googleapis\.com\/upload|posts\/insert[^\n]*uploadType/);
assert.match(avatar, /prepareBloggerMediaUpload\(/);
assert.match(avatar, /verifyBloggerMediaUpload\(/);
assert.match(main, /import \{ prepareBloggerMediaUpload, verifyBloggerMediaUpload/);
assert.match(main, /const prepared=await prepareBloggerMediaUpload/);
assert.match(main, /verifyBloggerMediaUpload\(API_BASE,prepared\)/);
assert.match(main, /Upload image to Blogger/);
assert.match(main, /Prepare Blogger video draft/);
const batchStart=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){');
const batchEnd=worker.indexOf('if(p==="/api/media"&&r.method==="GET"){',batchStart);
const batchRoute=worker.slice(batchStart,batchEnd);
assert.ok(batchStart>=0&&batchEnd>batchStart);
assert.match(batchRoute,/item\.assetId/);
assert.match(batchRoute,/a\.owner_id=\? AND a\.blog_id=\? AND a\.storage_provider='blogger'/);
assert.match(batchRoute,/A selected media asset is not owned by this account or Blogger blog/);
assert.doesNotMatch(batchRoute,/item\.mediaUrl|verifyBloggerMediaReference|INSERT INTO media_assets/);
const rawRegisterStart=worker.indexOf('if(p==="/api/media"&&r.method==="POST"){');
const rawRegisterEnd=worker.indexOf('if(p==="/media/proxy"&&r.method==="GET")',rawRegisterStart);
const rawRegister=worker.slice(rawRegisterStart,rawRegisterEnd);
assert.match(rawRegister,/Direct Blogger URL registration is disabled/);
assert.match(rawRegister,/},410\)/);
console.log("Shared Blogger media preparation and verification orchestration contract passed.");

const retryFile = {};
const firstRetryKey = getBloggerMediaIdempotencyKey(retryFile, "123456789", "avatar");
assert.equal(getBloggerMediaIdempotencyKey(retryFile, "123456789", "avatar"), firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey(retryFile, "987654321", "avatar"), firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey(retryFile, "123456789", "reply"), firstRetryKey);
assert.notEqual(getBloggerMediaIdempotencyKey({}, "123456789", "avatar"), firstRetryKey);
assert.match(main, /replyUploadAttempt/);
assert.match(main, /Retry same file safely/);

const rotatedRetryKey = rotateBloggerMediaIdempotencyKey(retryFile, "123456789", "avatar");
assert.notEqual(rotatedRetryKey, firstRetryKey);
assert.equal(getBloggerMediaIdempotencyKey(retryFile, "123456789", "avatar"), rotatedRetryKey);

const sessionValues = new Map();
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: key => sessionValues.get(key) ?? null,
    setItem: (key, value) => sessionValues.set(key, value),
    removeItem: key => sessionValues.delete(key)
  }
});
const fileAcrossReloadA = { name: "same.png", size: 1024, lastModified: 1700000000000, type: "image/png" };
const fileAcrossReloadB = { name: "same.png", size: 1024, lastModified: 1700000000000, type: "image/png" };
const persistentKey = getBloggerMediaIdempotencyKey(fileAcrossReloadA, "123456789", "avatar");
assert.equal(getBloggerMediaIdempotencyKey(fileAcrossReloadB, "123456789", "avatar"), persistentKey);
const rotatedPersistentKey = rotateBloggerMediaIdempotencyKey(fileAcrossReloadA, "123456789", "avatar");
assert.notEqual(rotatedPersistentKey, persistentKey);
const fileAcrossReloadC = { name: "same.png", size: 1024, lastModified: 1700000000000, type: "image/png" };
assert.equal(getBloggerMediaIdempotencyKey(fileAcrossReloadC, "123456789", "avatar"), rotatedPersistentKey);
delete globalThis.sessionStorage;
