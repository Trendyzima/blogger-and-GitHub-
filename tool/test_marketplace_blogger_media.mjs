import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const marketplace=readFileSync(new URL("../src/marketplace.tsx",import.meta.url),"utf8");
const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/marketplace.css",import.meta.url),"utf8");
test("Marketplace receives the connected Blogger blog and loads the shared verified media library",()=>{
 assert.ok(main.includes('blogId={draftBlogId||validConnectedBlogs[0]?.blog_id||""}'));
 assert.ok(marketplace.includes('fetch(apiBase+"/api/media?blogId="+encodeURIComponent(blogId)'));
 assert.ok(marketplace.includes('item.blog_id===blogId&&item.mime_type?.startsWith("image/")'));
});
test("product photo selection uses verified media IDs for preview and preserves the existing Blogger URL contract",()=>{
 for(const token of ['Product photo from your Blogger library','apiBase+"/media/"+encodeURIComponent(asset.id)','imageUrl===asset.media_url','onClick={()=>setImageUrl(asset.media_url)}','/api/market/products','Or paste an existing Blogger-hosted image URL'])assert.ok(marketplace.includes(token),"missing "+token);
});
test("Marketplace media picker exposes accessible selection and responsive styling",()=>{
 assert.ok(marketplace.includes('aria-pressed={imageUrl===asset.media_url}'));
 assert.ok(marketplace.includes('aria-label="Choose a verified Blogger product photo"'));
 assert.ok(css.includes('.market-media-picker-grid'));
 assert.ok(css.includes('.market-media-picker-item.selected'));
});
