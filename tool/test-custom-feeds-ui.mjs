import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

assert.match(app, /page==="feeds"&&<section className="directory-panel feed-hub"/, "Custom feeds must remain on the existing feeds route");
assert.doesNotMatch(app, /className="searchbox"/, "The duplicate header search input must not be rendered");
assert.match(app, /aria-label="Open unified search"/, "Desktop navigation must lead to the unified search page");
assert.match(app, /page==="search"&&<section className="search-page-intro"/, "Unified search must have one dedicated page");
assert.match(app, /aria-label="Search all Testagram content"/, "The dedicated search page must own the global search input");
assert.ok(app.includes('fetch(API_BASE+"/api/search?q="'), "The global search must continue using the unified search API");
assert.doesNotMatch(app, /\(page==="home"\|\|page==="posts"\|\|page==="search"\)&&<section className="composer"/, "The search page must not show a duplicate post composer above discovery");
assert.match(app, /fetch\(API_BASE\+"\/api\/custom-feeds"/, "The page must continue loading feeds from the existing Worker API");
assert.match(app, /setCustomFeeds\(v=>\[d\.feed,...v\]\)/, "Successful creation must immediately update the directory");
assert.match(app, /pinnedFeedIds/, "The page must retain pinned timeline management");
assert.match(app, /feed-builder-form/, "The page must provide a structured feed-builder workspace");
assert.match(app, /feed-live-preview/, "The page must provide a live preview");
assert.match(app, /feedName\.trim\(\)\|\|"Your next favourite feed"/, "The live preview must be backed by existing form state");
assert.match(app, /feedTopics\.split\(","\)/, "Topic chips must preview the selected topics");
assert.match(app, /feedVisibility==="public"/, "The preview must reflect the selected visibility");
assert.match(css, /\.feed-hub-hero/, "The page must have a distinctive discovery hero");
assert.match(css, /grid-template-columns:minmax\(0,1fr\)/, "The mobile builder must collapse to a single column");
assert.match(css, /min-height:49px/, "Mobile form controls must have comfortable touch dimensions");
assert.match(css, /\.feed-live-preview\{position:sticky/, "Desktop preview must remain visible while configuring the feed");
assert.match(app, /feed-builder-active/, "The feed builder must identify its mobile navigation state");
assert.match(css, /\.mobile-nav\.feed-builder-active \.mobile-create\{display:none!important\}/, "The duplicate floating composer action must be hidden on the feed builder");
console.log("PASS: custom feed route/API, live preview, builder, responsive layout and touch target contracts verified");
