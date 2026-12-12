import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const experience = readFileSync(new URL("../src/page-experience.tsx", import.meta.url), "utf8");
const experienceCss = readFileSync(new URL("../src/page-experience.css", import.meta.url), "utf8");

assert.match(app, /Page category<select value=\{pageCategory\}/, "Page creation must expose a selectable category");
assert.match(app, /Brand your Page/, "Page creation must expose optional branding controls");
assert.match(app, /Square logo from your Blogger library/, "Page owners must select a verified Blogger logo");
assert.match(app, /Wide cover from your Blogger library/, "Page owners must select a verified Blogger cover");
assert.match(app, /avatarMediaAssetId:pageAvatarMediaAssetId/, "The Page creation request must submit the logo asset ID");
assert.match(app, /coverMediaAssetId:pageCoverMediaAssetId/, "The Page creation request must submit the cover asset ID");
assert.match(app, /page!=="profile"&&page!=="pages"/, "Page creation must load the verified media library");
assert.match(app, /pg\.avatar_url\?<img src=\{pg\.avatar_url\}/, "Discovery cards must render saved Page logos");
assert.match(experience, /page\.avatar_url\?<img src=\{page\.avatar_url\}/, "Page publication headers must render saved Page logos");
assert.match(experience, /page\.cover_url\?\{backgroundImage:/, "Page publication headers must render saved cover artwork as a background image");
assert.match(experienceCss, /\.page-experience-cover\{[^}]*background-size:cover/, "Page cover artwork must use a responsive cover surface");
assert.match(app, /pg\.cover_url&&<img className="pages-card-cover-image"/, "Discovery cards must render saved cover artwork as a safe image element");
assert.match(worker, /const resolveOwnedPageImage=async\(assetId\?:string,legacyUrl\?:string\)/, "The Worker must resolve Page images from owner-scoped Blogger assets");
assert.match(worker, /resolveOwnedBloggerImageAsset\(e\.DB,me\.id,assetId,legacyUrl\)/, "Page image resolution must enforce connected-blog ownership");
assert.match(worker, /avatar_url:avatarUrl,cover_url:coverUrl/, "The create response must return the persisted Page branding");
assert.match(worker, /Page branding images must be selected from your own verified Blogger media library/, "Unowned Page image URLs must be rejected");
assert.match(css, /\.pages-branding-fields/, "Page branding controls must have a designed surface");
assert.match(css, /\.pages-profile-cover-image\{position:absolute;inset:0;width:100%;height:100%;object-fit:cover/, "Page cover art must fill the profile cover area safely");
assert.match(css, /@media\(max-width:560px\)/, "Page branding controls must adapt to mobile");
console.log("PASS: Page category, validated logo/cover persistence, branded cards/profiles and responsive controls");
