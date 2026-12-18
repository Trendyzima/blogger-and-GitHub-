import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const picker=readFileSync(new URL("../src/BloggerMediaPicker.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/blogger-media-picker.css",import.meta.url),"utf8");
const orchestrator=readFileSync(new URL("../src/media-upload-orchestrator.ts",import.meta.url),"utf8");
const marketplace=readFileSync(new URL("../src/marketplace.tsx",import.meta.url),"utf8");
const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const access=readFileSync(new URL("../worker/blogger-access.ts",import.meta.url),"utf8");
test("shared picker uses the common Blogger preparation and verification contract",()=>{
 for(const token of ["prepareBloggerMediaUpload","verifyBloggerMediaUpload","URL.createObjectURL","URL.revokeObjectURL","Upload image to Blogger","Prepare Blogger video draft","Check upload status","onSelect(asset)","deliveryMode===\"mail2blogger\"","deliveryMode===\"blogger_editor\""]) assert.ok(picker.includes(token),token);
 assert.ok(!picker.includes("fetch("),"the picker must not implement a second upload API");
 assert.ok(!picker.includes("FormData")&&!picker.includes("arrayBuffer()")&&!picker.includes("readAsDataURL"),"the picker must use the shared orchestrator");
 assert.ok(picker.includes("image/jpeg,image/png,image/gif,image/webp,image/avif"));
 assert.ok(picker.includes("12*1024*1024"));
 assert.ok(!picker.includes("25*1024*1024"));
 assert.ok(picker.includes("image/webp")&&picker.includes("image/avif"));
 assert.ok(orchestrator.includes('base + "/api/media/upload"'));
 assert.ok(orchestrator.includes('deliveryMode: "mail2blogger"'));
 assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
 assert.ok(orchestrator.includes("/api/media/upload-status?key="));
 assert.ok(orchestrator.includes("owned, verified Blogger-hosted asset"));
 assert.ok(picker.includes("eligibleBlogs=React.useMemo(()=>blogs.filter(blog=>/^\\d{5,30}$/"));
});
test("images auto-verify while videos retain the supported Blogger editor handoff",()=>{
 assert.ok(picker.includes("await verifyBloggerMediaUpload(apiBase,target,setProgress)"));
 assert.ok(picker.includes("void verify(pending)"));
 assert.ok(picker.includes("Image sent through Blogger's official email-post feature"));
 assert.ok(picker.includes("Open Blogger separately"));
 assert.ok(picker.includes("No media bytes have been uploaded yet"));
 assert.ok(picker.includes("Insert {pending.mediaType} control"));
 assert.ok(picker.includes("pending.mediaType === \"image\" ? \"Image\" : \"Video\""));
 assert.ok(worker.includes("buildMail2BloggerMimeMessage"));
 assert.ok(worker.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
 assert.ok(worker.includes("Direct Blogger URL registration is disabled"));
});
test("shared picker keeps Blogger-native media instructions and responsive controls",()=>{
 assert.match(picker,/mediaType==="image"/);
 assert.ok(picker.includes('const VIDEO_TYPES=new Set(["video/mp4","video/webm","video/ogg"])'));
 assert.ok(picker.includes('mediaType==="image"?IMAGE_TYPES:VIDEO_TYPES'));
 assert.match(picker,/asset\.mime_type\.split\("\/"\)\[0\]!==mediaType/);
 assert.match(css,/\.blogger-media-picker/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.match(picker,/aria-busy=\{busy\}/);
 assert.ok(picker.includes("Blogger remains the permanent media host"));
 assert.doesNotMatch(picker,/window\.open/,"the picker must not force a new browser window");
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
 assert.match(worker,/Public Blogger media cannot be attached to private community discussions/);
 assert.ok(worker.includes('c.privacy==="private"&&mediaAssetIds.length'));
 assert.ok(worker.includes('const mediaUnavailable=c.privacy==="private"&&parsed.length>0'));
 assert.ok(worker.includes("media:mediaUnavailable?[]:parsed"));
 assert.ok(worker.includes('c.privacy==="private"&&!member'));
});
test("Profile cover and post composer share the same verified Blogger picker",()=>{
 assert.match(main,/purpose="Profile cover image"/);
 assert.match(main,/purpose="Testagram post photos" mediaType="image"/);
 assert.match(main,/purpose="Testagram post video" mediaType="video"/);
 assert.match(main,/Only verified Blogger assets can be published/);
});

test("pending media recovery is isolated to a signed-in owner",()=>{
 assert.match(picker,/if\(!ownerId\)return null;/);
 assert.match(picker,/function writePending\(pending:PreparedBloggerMediaUpload,purpose:string,ownerId:string\)\{\s*if\(!ownerId\)return;/);
 assert.match(picker,/function clearPending\(pending:PreparedBloggerMediaUpload,purpose:string,ownerId:string\)\{\s*if\(!ownerId\)return;/);
 assert.match(picker,/if\(!ownerId\|\|!file\|\|!blogId\|\|busy\|\|disabled\|\|pending\)return;/);
 assert.match(picker,/disabled=\{busy\|\|disabled\|\|!ownerId\|\|!!pending\|\|!eligibleBlogs.length\}/);
});

test("composer can publish selected local photos in one action",()=>{
 assert.match(main,/for\(const item of localMedia\)\{const prepared=await prepareBloggerMediaUpload/);
 assert.match(main,/uploadedLocalAssets\.push\(asset\)/);
 assert.doesNotMatch(main,/disabled=\{publishBusy\|\|!accountUser\|\|!hasValidDraftBlog\|\|!!localMedia\.length/);
 assert.match(main,/localMedia\.some\(item=>item\.file\.type\.startsWith\("video\/"\)\)\?"Continue with Blogger video uploader":"Publish to Testagram"/);
});
test("Blogger post synchronization uses the documented posts.get query contract",()=>{
 const syncStart=worker.indexOf('if(p==="/api/media/draft-sync"&&r.method==="POST"){');
 const syncEnd=worker.indexOf('if(p==="/api/media/batch"&&r.method==="POST"){',syncStart);
 assert.ok(syncStart>=0&&syncEnd>syncStart);
 const syncRoute=worker.slice(syncStart,syncEnd);
 const getStart=syncRoute.indexOf('const postUrl=bloggerApiUrl(');
 const getEnd=syncRoute.indexOf('let upstream:Response',getStart);
 const postGetRequest=syncRoute.slice(getStart,getEnd);
 assert.match(postGetRequest,/postUrl\.searchParams\.set\("view","AUTHOR"\)/);
 assert.doesNotMatch(postGetRequest,/fetchBody|fetchImages/);
});
test("successful Blogger source synchronization selects verified media into the composer",()=>{
 assert.match(main,/const syncedImages=\(data\.media\?\.registeredImages\|\|\[\]\)/);
 assert.match(main,/const syncedVideos=\(data\.media\?\.registeredVideos\|\|\[\]\)/);
 assert.match(main,/setDraftSelectedImages\(current=>Array\.from\(new Set\(\[\.\.\.current,\.\.\.syncedImages\.map/);
 assert.match(main,/setDraftVideoUrl\(syncedVideos\[0\]\.media_url\)/);
});

test("Blogger draft listing and source sync refresh rejected Google access tokens once",()=>{
 assert.match(worker,/async function fetchBloggerApi\(url:URL,token:string,timeoutMs=20000\)/);
 assert.match(worker,/if\(response\.status<500\|\|attempt===1\)return response/);
 const refresh=worker.slice(worker.indexOf("async function fetchBloggerApiForUser"),worker.indexOf("async function bloggerApiFailureHint"));
 assert.match(refresh,/retryBloggerRequestAfterUnauthorized/);
 assert.match(refresh,/currentToken=>fetchBloggerApi\(url,currentToken,timeoutMs\)/);
 assert.match(refresh,/bloggerTokenCache\.delete\(userId\)/);
 assert.match(access,/if \(response\.status !== 401\) return \{ response, token: initialToken \}/);
 assert.match(access,/await response\.body\?\.cancel\(\)/);
 assert.match(worker,/fetchBloggerApiForUser\(api,me\.id,e\)/);
 assert.match(worker,/fetchBloggerApiForUser\(draftListUrl,me\.id,e,token\)/);
 assert.match(worker,/fetchBloggerApiForUser\(postUrl,me\.id,e,token\)/);
});
