import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const marketplace=readFileSync(new URL("../src/marketplace.tsx",import.meta.url),"utf8");
const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/marketplace.css",import.meta.url),"utf8");
const picker=readFileSync(new URL("../src/BloggerMediaPicker.tsx",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
test("Marketplace receives the connected Blogger blog and loads its verified media library",()=>{
 assert.ok(main.includes('blogId={draftBlogId||validConnectedBlogs[0]?.blog_id||""}'));
 assert.ok(marketplace.includes('fetch(apiBase+"/api/media?blogId="+encodeURIComponent(blogId)'));
 assert.ok(marketplace.includes('item.blog_id===blogId&&item.mime_type?.startsWith("image/")'));
 assert.ok(marketplace.includes('cache:"no-store"'));
});
test("product photo selection uses verified media IDs and retains the local device upload path",()=>{
 for(const token of ['Product photo from your Blogger library','apiBase+"/media/"+encodeURIComponent(asset.id)','imageAssetId:imageAsset?.id||undefined','onClick={()=>setImageAsset(asset)}','/api/market/products','Choose an existing Blogger photo'])assert.ok(marketplace.includes(token),"missing "+token);
 assert.ok(marketplace.includes('purpose="Marketplace product photo"'));
 assert.ok(marketplace.includes("BloggerMediaPicker"));
 assert.ok(picker.includes("Upload image to Blogger"));
});
test("Marketplace media picker exposes accessible selection and responsive styling",()=>{
 assert.ok(marketplace.includes('aria-pressed={imageAsset?.id===asset.id}'));
 assert.ok(marketplace.includes('aria-label="Choose a verified Blogger product photo"'));
 assert.ok(css.includes('.market-media-picker-grid'));
 assert.ok(css.includes('.market-media-picker-item.selected'));
});

test("Marketplace create and update accept only images from an actively connected seller-owned Blogger blog",()=>{
 assert.ok(worker.includes("async function resolveOwnedBloggerImageAsset(db:any,ownerId:string,assetId?:string,legacyUrl?:string)"),"Marketplace must use the shared owner resolver");
 assert.ok(worker.includes("JOIN connected_blogs b ON b.blog_id=a.blog_id AND b.user_id=a.owner_id"),"Marketplace image resolution must require the Blogger blog to remain connected to its owner");
 assert.ok(worker.includes("imageUrl=await resolveOwnedBloggerImageAsset"));
 assert.ok(worker.includes("imageAssetId?:string"));
 assert.ok(worker.includes("Select a verified Blogger-hosted product photo from your media library"));
});
