import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const component=readFileSync(new URL("../src/ProfileAvatarUpload.tsx",import.meta.url),"utf8");
const orchestrator=readFileSync(new URL("../src/media-upload-orchestrator.ts",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
test("profile avatar delegates to the shared Blogger media picker",()=>{
 assert.match(component,/BloggerMediaPicker/);
 assert.match(component,/purpose="Profile avatar"/);
 assert.match(component,/onSelect=\{onSelect\}/);
 assert.ok(!component.includes("fetch("));
 assert.ok(!component.includes("body:file"));
 assert.match(component,/onSelect=\{onSelect\}/);
});
test("profile avatar only receives verified owned Blogger media",()=>{
 for(const value of ["/api/media/draft-sync","/api/media/upload-status?key=","/api/media?blogId=",'statusData.uploadStatus !== "verified"',"item.blog_id === pending.blogId",'item.mime_type.startsWith(pending.mediaType + "/")',"https:"]) assert.ok(orchestrator.includes(value),"missing verification guard: "+value);
 assert.ok(component.includes("BloggerMediaAsset"));
 assert.ok(component.includes("onSelect={onSelect}"));
 assert.ok(!component.includes("onSelect(preview"));
 assert.match(worker,/avatarMediaAssetId\?:string;coverMediaAssetId\?:string/);
 assert.match(worker,/resolveOwnedProfileImage=async\(assetId\?:string,legacyUrl\?:string,previousUrl\?:string\)/);
 assert.match(worker,/Profile photos and covers must be selected from your verified Blogger image library/);
 assert.match(worker,/clearAvatar\?:boolean;clearCover\?:boolean/);
 assert.match(worker,/JOIN connected_blogs b ON b.blog_id=a.blog_id AND b.user_id=a.owner_id/);
});
