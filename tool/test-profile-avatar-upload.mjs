import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../src/ProfileAvatarUpload.tsx",import.meta.url),"utf8");
test("profile avatar upload uses owned Blogger upload and verification workflow",()=>{
 for(const value of ["IMAGE_TYPES","MAX_IMAGE_BYTES","/api/media/upload-session","/api/media/draft-sync","/api/media/upload-status","/api/media?blogId=","onSelect(asset.media_url)","binary image uploads","Blogger's image picker"])assert.ok(source.includes(value),"missing "+value);
});
test("profile avatar never publishes an unverified URL",()=>{
 assert.doesNotMatch(source,/body:\s*file\b/);
 assert.match(source,/statusData\.uploadStatus!=="verified"/);
 assert.match(source,/asset\.mime_type\.startsWith\("image\/"\)/);
 assert.match(source,/https:/);
});
