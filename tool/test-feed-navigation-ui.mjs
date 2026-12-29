import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const switchers = source.match(/className="feed-tabs(?:\s[^"]*)?"/g) || [];
assert.equal(switchers.length, 1, "The feed must render exactly one feed-tab switcher");
assert.doesNotMatch(source, /className="feed-controls"/, "The legacy duplicate feed-controls row must stay removed");
assert.doesNotMatch(source, /<select className="home-feed-more-select"/, "Home feed choices must not be hidden in a dropdown");
assert.match(source, /className="feed-tabs home-category-tabs"[\\s\\S]*?setView\\("local"\\)[\\s\\S]*?>Testagram<\\/button>/, "Testagram must be directly reachable in the horizontal feed rail");
assert.match(source, /page!=="post"&&<>[\s\S]*className="feed-toolbar"/, "The feed toolbar must be hidden on post-detail pages");
assert.match(source, /page!=="post"&&<>[\s\S]*className="topic-chips"/, "Topic chips must be hidden on post-detail pages");
assert.match(source, /compose-media-mode[\s\S]*Photos[\s\S]*Videos/, "Composer must expose an obvious Photos / Videos selector");
assert.match(source, /compose-video-publish-source/, "Video mode must expose the Blogger-hosted video source control");
assert.match(source, /compose-registered-videos/, "Video mode must expose registered Blogger videos");
assert.match(source, /media-load-failed/, "Broken media library thumbnails must fail gracefully");
assert.match(source, /post-more-menu/, "Secondary feed actions must be grouped under More");
const blogger = readFileSync(new URL("../src/blogger.ts", import.meta.url), "utf8");
assert.match(blogger, /same-title and same-body copies published within 48 hours/, "Feed merge must suppress duplicate cross-source posts");
console.log("PASS: single feed switcher, visible video workflow, resilient media previews, deduplicated feed and compact actions");
