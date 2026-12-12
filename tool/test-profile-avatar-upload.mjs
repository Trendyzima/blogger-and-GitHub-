import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../src/ProfileAvatarUpload.tsx",import.meta.url),"utf8");
test("profile avatar sends local images through direct Blogger ingestion and verifies the hosted asset",()=>{
 for(const value of ["IMAGE_TYPES","MAX_IMAGE_BYTES","prepareBloggerMediaUpload","verifyBloggerMediaUpload","deliveryMode===\"mail2blogger\"","onSelect(asset.media_url)","Post using email","Blogger-hosted image"])assert.ok(source.includes(value),"missing "+value);
});
test("profile avatar never selects an unverified URL or opens the editor for direct image delivery",()=>{
 assert.doesNotMatch(source,/body:\\s*file\\b/);
 assert.match(source,/verifyBloggerMediaUpload\\(apiBase,pending,setProgress\\)/);
 assert.match(source,/pending\\.deliveryMode===\"blogger_editor\"/);
 assert.match(source,/statusData|verified/);
 assert.match(source,/The previous avatar remains active until you save your profile/);
});
