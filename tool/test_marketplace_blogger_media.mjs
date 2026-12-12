import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const marketplace=readFileSync(new URL("../src/marketplace.tsx",import.meta.url),"utf8");
const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/marketplace.css",import.meta.url),"utf8");
test("Marketplace receives the connected Blogger blog and loads the shared verified media library",()=>{
 assert.ok(main.includes('blogId={draftBlogId||validConnectedBlogs[0]?.blog_id||""}'));
 assert.ok(marketplace.includes('fetch(apiBase+"/api/media?blogId="+encodeURIComponent(blogId)'));
 assert.ok(marketplace.includes('item.blog_id===blogId&&item.mime_type?.startsWith("image/")'));
});
test("product photo selection submits verified media IDs and rejects unregistered URLs",()=>{
 for(const token of ['Product photo from your Blogger library','apiBase+"/media/"+encodeURIComponent(asset.id)','imageUrl===asset.media_url','onClick={()=>{setImageUrl(asset.media_url);setImageAssetId(asset.id)}}','imageAssetId:imageAssetId||undefined','/api/market/products','Or paste a URL from your verified Blogger media library'])assert.ok(marketplace.includes(token),"missing "+token);
});
test("Marketplace Worker enforces seller-owned Blogger media for create and update",()=>{
 const start=worker.indexOf('if(p==="/api/market/products"&&r.method==="POST"){');
 assert.ok(start>=0);
 assert.ok(worker.includes("imageAssetId?:string"));
 assert.ok(worker.includes("resolveOwnedPageImage=async(assetId?:string,legacyUrl?:string)"));
 assert.ok(worker.includes("Select a verified Blogger-hosted product photo from your media library; it must belong to your connected account."));
 assert.ok(worker.includes("A selected media asset is not owned by this account or Blogger blog"));
});
test("Marketplace media picker exposes accessible selection and responsive styling",()=>{
 assert.ok(marketplace.includes('aria-pressed={imageUrl===asset.media_url}'));
 assert.ok(marketplace.includes('aria-label="Choose a verified Blogger product photo"'));
 assert.ok(css.includes('.market-media-picker-grid'));
 assert.ok(css.includes('.market-media-picker-item.selected'));
});
