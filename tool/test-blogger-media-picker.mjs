import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const picker=readFileSync(new URL("../src/BloggerMediaPicker.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/blogger-media-picker.css",import.meta.url),"utf8");
const orchestrator=readFileSync(new URL("../src/media-upload-orchestrator.ts",import.meta.url),"utf8");
test("shared picker uses the common Blogger preparation and verification contract",()=>{
 for(const token of ["prepareBloggerMediaUpload","verifyBloggerMediaUpload","URL.createObjectURL","URL.revokeObjectURL","Draft ID:","Verify and select media","Blogger's web editor","official Android app","local preview","onSelect(asset)"]) assert.ok(picker.includes(token),token);
 assert.ok(!picker.includes("fetch("),"the picker must not implement a second upload API");
 assert.ok(!picker.includes("FormData")&&!picker.includes("arrayBuffer()")&&!picker.includes("readAsDataURL"),"local bytes must not be sent by this UI");
 assert.match(orchestrator,/metadata only/);
});
test("shared picker keeps Blogger-native media instructions and responsive controls",()=>{
 assert.match(picker,/mediaType==="image"/);
 assert.match(picker,/mediaType==="video"/);
 assert.match(picker,/asset\.mime_type\.split\("\/"\)\[0\]!==mediaType/);
 assert.match(css,/\.blogger-media-picker/);
 assert.match(css,/@media\(max-width:520px\)/);
 assert.doesNotMatch(picker,/href=.*blogger\.com|window\.open/,"the picker must not force navigation away from Testagram");
});
