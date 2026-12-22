import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const ui=readFileSync("src/marketplace.tsx","utf8");
const css=readFileSync("src/marketplace.css","utf8");
const worker=readFileSync("worker/index.ts","utf8");
for(const token of ["Saved (","Questions & answers","Buyer reviews","Verified-purchase review","Seller workspace","Your listings","Submit for review","View products","/api/market/wishlist","/api/market/products/questions","/api/market/products/reviews","/api/market/seller/insights","/api/market/seller/products"]) assert.ok(ui.includes(token),token);
for(const token of ["/api/market/wishlist","/api/market/collections","/api/market/products/questions","/api/market/products/reviews","/api/market/products/reviews/helpful","/api/market/seller/insights","/api/market/seller/products"]) assert.ok(worker.includes(token),token);
assert.match(ui,/BloggerMediaPicker/);
assert.match(ui,/purpose="Marketplace product photo"/);
assert.match(ui,/imageAssetId:imageAsset\?\.id/);
assert.ok(ui.includes("imageAssetId:imageAsset?.id||undefined"));
assert.doesNotMatch(ui,/Product image URL|paste its HTTPS image URL/);
assert.match(worker,/const base="SELECT a\.id,a\.media_url[\s\S]*?a\.owner_id=\? AND a\.storage_provider='blogger' AND a\.mime_type LIKE 'image\/%' AND EXISTS\(SELECT 1 FROM connected_blogs cb WHERE cb\.user_id=a\.owner_id AND cb\.blog_id=a\.blog_id AND upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)\)"/);
assert.match(worker,/Select a verified Blogger-hosted product photo from your media library/);
assert.match(worker,/o\.status='delivered' AND i\.product_id=/);
assert.match(worker,/q\.seller_id!==me\.id/);
assert.match(css,/market-product-community/);
assert.match(css,/market-seller-listings/);
assert.match(css,/@media\(max-width:620px\)/);

assert.match(ui,/\[privateError,setPrivateError\]/,"Marketplace private account failures must not be rendered as empty account data");
assert.match(ui,/setCart\(\[\]\);setOrders\(\[\]\);setSales\(\[\]\);setSavedProducts\(\[\]\);setSellerProducts\(\[\]\);setSellerInsights\(null\);if\(!signedIn\|\|!apiBase\)return/,"Clear prior account data before fetching the current member account");
assert.match(ui,/\[apiBase,signedIn,ownerId\]/,"Reload private marketplace data when the authenticated owner changes");
assert.match(ui,/role="alert">\{privateError\} <button type="button" onClick=\{\(\)=>void loadPrivate\(\)\}>Retry account data/);

console.log("PASS: Marketplace product photos use the shared Blogger picker and server-side media ownership checks.");


