import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const switchers = source.match(/className="feed-tabs(?:\s[^"]*)?"/g) || [];
assert.equal(switchers.length, 1, "The feed must render exactly one feed-tab switcher");
assert.doesNotMatch(source, /className="feed-controls"/, "The legacy duplicate feed-controls row must stay removed");
assert.doesNotMatch(source, /home-feed-more-select|home-feed-more-rail|home-feed-more-label/, "All feed destinations must remain in one horizontal rail, not a nested tray or dropdown");
for (const feed of ["For you", "Following", "Testagram", "Federated", "Media", "Saved posts"]) {
  assert.match(source, new RegExp(">" + feed + "<"), `The horizontal feed rail must expose ${feed}`);
}
assert.match(source, /\["News","Fashion","Sports","Entertainment"\]\.map\(category=>/, "News, Fashion, Sports and Entertainment must be direct category buttons, not a dropdown");
assert.match(source, /customFeeds\.filter\([\s\S]*pinnedFeedIds\.includes/, "Pinned custom feeds must remain reachable in the feed rail");
assert.match(source, /sort\(\(a:any,b:any\)=>\{const ai=pinnedFeedIds\.indexOf\(a\.id\),bi=pinnedFeedIds\.indexOf\(b\.id\);return \(ai<0\?Number\.MAX_SAFE_INTEGER:ai\)-\(bi<0\?Number\.MAX_SAFE_INTEGER:bi\)\}/, "Active unpinned feeds must not jump ahead of the user’s pinned order");
const homeFeedCss = readFileSync(new URL("../src/home-feed-experience.css", import.meta.url), "utf8");
assert.match(homeFeedCss, /home-category-tabs[\s\S]*?flex-wrap:\s*nowrap/, "The feed rail must remain a single horizontal row");
assert.match(homeFeedCss, /home-category-tabs[\s\S]*?overflow-x:\s*auto/, "The feed rail must support horizontal scrolling");
assert.match(homeFeedCss, /-webkit-overflow-scrolling:\s*touch/, "The feed rail must support native touch momentum scrolling");
assert.match(homeFeedCss, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?home-category-tabs[\s\S]*?scroll-behavior:auto/, "The feed rail must disable smooth scrolling for reduced-motion users");
assert.match(source, /page!=="post"&&page!=="desk"&&page!=="explore"&&page!=="news"&&page!=="sports"&&<>[\s\S]*className="feed-toolbar"/, "The feed toolbar must be hidden on post-detail, desk and discovery pages");
assert.match(source, /page!=="post"&&page!=="explore"&&page!=="news"&&page!=="sports"&&page!=="desk"&&<>[\s\S]*className="topic-chips"/, "Topic chips must stay out of post-detail, desk and discovery pages");
assert.match(source, /compose-media-mode[\s\S]*Photos[\s\S]*Videos/, "Composer must expose an obvious Photos / Videos selector");
assert.match(source, /compose-video-publish-source/, "Video mode must expose the Blogger-hosted video source control");
assert.match(source, /compose-registered-videos/, "Video mode must expose registered Blogger videos");
assert.match(source, /media-load-failed/, "Broken media library thumbnails must fail gracefully");
assert.match(source, /post-more-menu/, "Secondary feed actions must be grouped under More");
const blogger = readFileSync(new URL("../src/blogger.ts", import.meta.url), "utf8");
assert.match(blogger, /const contentSeen=new Map<string,number>\(\)/, "Feed merge must track normalized content duplicates");
assert.match(blogger, /48\*60\*60\*1000/, "Near-identical content must be deduplicated within the documented 48-hour window");
console.log("PASS: single feed switcher, visible video workflow, resilient media previews, deduplicated feed and compact actions");
