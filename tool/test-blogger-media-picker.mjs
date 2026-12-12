import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const picker=readFileSync(new URL("../src/BloggerMediaPicker.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/blogger-media-picker.css",import.meta.url),"utf8");
const orchestrator=readFileSync(new URL("../src/media-upload-orchestrator.ts",import.meta.url),"utf8");
const marketplace=readFileSync(new URL("../src/marketplace.tsx",import.meta.url),"utf8");
const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
test("shared picker uses the common Blogger preparation and verification contract",()=>{
 for(const token of ["prepareBloggerMediaUpload","verifyBloggerMediaUpload","URL.createObjectURL","URL.revokeObjectURL","Draft ID:","Verify and select media","Blogger's web editor","official Android app","local preview","onSelect(asset)"]) assert.ok(picker.includes(token),token);
 assert.ok(!picker.includes("fetch("),"the picker must not implement a second upload API");
 assert.ok(!picker.includes("FormData")&&!picker.includes("arrayBuffer()")&&!picker.includes("readAsDataURL"),"local bytes must not be sent by this UI");
 assert.match(orchestrator,/metadata only/);
 assert.ok(picker.includes('blog=>/^\\d{5,30}$/'),"connected Blogger blog IDs must be validated as digits");
 assert.ok(orchestrator.includes('statusData.uploadStatus !== "verified"'));
 assert.ok(orchestrator.includes("item.blog_id === pending.blogId"));
 assert.ok(orchestrator.includes("item.mime_type.startsWith(pending.mediaType"));
 assert.ok(orchestrator.includes("/^https:"));
});
test("shared picker keeps Blogger-native media instructions and responsive controls",()=>{
 assert.match(picker,/mediaType==="image"/);
 assert.match(picker,/mediaType==="video"/);
 assert.match(picker,/asset\.mime_type\.split\("\/"\)\[0\]!==mediaType/);
 assert.match(css,/\.blogger-media-picker/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.doesNotMatch(picker,/href=.*blogger\.com|window\.open/,"the picker must not force navigation away from Testagram");
});

test("Marketplace product images use verified Blogger media asset IDs",()=>{
 assert.match(marketplace,/BloggerMediaPicker/);
 assert.ok(marketplace.includes("imageAssetId:imageAsset?.id"));
 assert.match(worker,/storage_provider='blogger'/);
});
test("Page logo and cover use verified Blogger media asset IDs",()=>{
 assert.match(main,/purpose="Page square logo"/);
 assert.match(main,/purpose="Page cover image"/);
 assert.match(main,/purpose="Threaded reply attachment"/);
 assert.match(main,/purpose="Threaded reply video"/);
 assert.match(main,/avatarMediaAssetId:pageAvatarMediaAssetId/);
 assert.match(main,/coverMediaAssetId:pageCoverMediaAssetId/);
});

test("Community discussions use the shared picker and protect private communities",()=>{
 assert.match(main,/purpose="Community discussion photo"/);
 assert.match(main,/purpose="Community discussion video"/);
 assert.match(main,/selectCommunityMediaAsset/);
 assert.match(main,/Private communities cannot attach public Blogger media/);
 assert.match(worker,/Public Blogger media cannot be attached to private community discussions/);
 assert.match(worker,/SELECT id,privacy FROM communities WHERE id=\? AND status='active'/);
});
test("Profile cover and post composer share the same verified Blogger picker",()=>{
 assert.match(main,/purpose="Profile cover image"/);
 assert.match(main,/purpose=\{draftType==="video"\?"Testagram post video":"Testagram post photo"\}/);
 assert.match(main,/Only verified Blogger assets can be published/);
});
