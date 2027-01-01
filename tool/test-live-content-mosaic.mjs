import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = read("src/main.tsx");
const explore = read("src/explore-studio.tsx");
const homeDiscovery = read("src/home-discovery.tsx");
const mosaic = read("src/live-content-mosaic.css");
const packageJson = JSON.parse(read("package.json"));

assert.ok(app.includes('import "./live-content-mosaic.css";'), "The shared live mosaic stylesheet must load");
assert.ok(app.includes('<main className="main-feed" id="home" data-page={page}>'), "The active route must scope the feed presentation");
assert.ok(app.includes('data-testid="live-content-mosaic"'), "The homepage feed must expose its real-content mosaic surface");
assert.ok(app.includes('const shouldMixCommunityFeed=(page==="home"||page==="posts"||page==="desk"||page==="saved"'), "Home, Posts, Social Desk and Saved must share the Blogger/Fediverse mixer");
assert.ok(app.includes('(page==="profile"&&!!selectedProfile)'), "A selected creator profile must scope its mixed Blogger/Fediverse timeline");
assert.ok(app.includes('data-layout={(page==="home"||page==="posts")&&view==="latest"&&!activeFeedId&&!selectedProfile?"mosaic":"timeline"}'), "Only the default Home feed should use mosaic layout");
assert.ok(app.includes('federatedPosts={visibleFederatedDiscoveryPosts} mixWindow={feedMixWindow}'), "Explore must receive the same live Fediverse inventory and mix window");
assert.ok(app.includes('Math.floor(Date.now()/600000)'), "The source-mix window must rotate every ten minutes");
assert.ok(app.includes('window.addEventListener("focus",syncVisibleMixWindow)') && app.includes('document.addEventListener("visibilitychange",syncVisibleMixWindow)'), "The live refresh clock must reconcile on focus and visibility restoration");
assert.ok(!app.includes("setInterval(syncVisibleMixWindow"), "The ten-minute mix window must not create another periodic feed-request clock");
assert.ok(app.includes('document.addEventListener("visibilitychange",syncVisibleMixWindow)'), "Returning to a visible tab must reconcile the refresh window");
assert.ok(app.includes('if(page==="search"&&query.trim().length>=2)setSearchRefreshKey(current=>current+1)'), "Search results must refresh on the shared live window");
assert.ok(!app.includes("Date.now()-lastRefresh<75_000"), "Discovery routes must not run a second competing polling clock");
assert.ok(!app.includes('feedSessionActiveRef.current=pageRef.current!=="home"'), "Non-home discovery pages must not permanently block feed refresh");
assert.ok(!app.includes('feedSessionActiveRef.current=page!=="home"'), "Route changes must not hold feed refresh pending indefinitely");

assert.ok(explore.includes('import { mixCommunityFeed, type FederatedDiscoveryPost } from "./organic-feed";'), "Explore must use the shared source mixer");
assert.ok(explore.includes('const visibleEntries = React.useMemo'), "Explore must render one mixed inventory");
assert.ok(explore.includes('source === "federation"'), "Explore must preserve source-aware Fediverse cards");
assert.ok(explore.includes('href={safeRemoteUrl(entry.post.url)}'), "Fediverse cards must link to the originating post");
assert.ok(explore.includes('data-source="blogger"') && explore.includes('data-source="federation"'), "Mosaic cards must identify their real source");
assert.ok(homeDiscovery.includes("refreshKey?: number") && homeDiscovery.includes("[apiBase, signedIn, accountKey, refreshKey]"), "The retained Home Discovery module must preserve its refresh contract if reintroduced");
assert.match(app, /page==="explore"&&<DeferredSectionBoundary sectionName="Home discovery"[^]*?<HomeDiscovery\b/, "Explore must retain complementary Home discovery beside the single Explore Studio mount");
assert.doesNotMatch(app.slice(app.indexOf('{page==="home"&&<HomeFeatureMosaic'), app.indexOf('{page==="explore"&&<DeferredSectionBoundary')), /<HomeDiscovery\b/, "HomeDiscovery must remain off the primary Home timeline");
assert.ok(app.includes("const videoPostsRef=React.useRef<SocialPost[]>([])"), "Video discovery must retain a live inventory reference");
assert.ok(app.includes("Date.now()-lastRefresh<590000") && app.includes("refreshVideoInventory"), "The video feed must refresh its real inventory while visible");
assert.ok(app.includes("setFeedCursor(current=>Math.max(current,r.nextStartIndex))"), "Prepending fresh content must preserve the server pagination cursor and not skip older feed entries");
assert.ok(app.includes("federatedFeedHasMore") && app.includes("limit=50&offset=0") && app.includes("Promise.allSettled(tasks)"), "Home pagination must append trusted Fediverse batches while preserving successful Blogger pages");
assert.ok(app.includes("post-card--short") && app.includes("post-card--media") && app.includes("post-card--long"), "Homepage cards must adapt to short social notes, media and long-form posts");
assert.ok(mosaic.includes("grid-template-columns:minmax(0,1fr)") && mosaic.includes("grid-column:1 / -1"), "For You posts must occupy the full feed width in one vertical column");
assert.ok(mosaic.includes("grid-auto-flow:row") && mosaic.includes("grid-column:1/-1"), "Responsive breakpoints must not reintroduce half-width For You cards");
assert.ok(mosaic.includes(".federated-post-card .federated-post-content") && mosaic.includes("margin:8px 0 12px"), "Local and federated posts must share content spacing and typography");
assert.ok(!explore.includes("visiblePosts"), "Explore must not retain the Blogger-only list rendering");

for (const selector of [
  ':is(.main-feed[data-page="home"],.main-feed[data-page="posts"]) .posts-list[data-layout="mosaic"]',
  '.post-card:nth-of-type(5n+1)',
  '.post-image-grid img',
  '.post-video video',
  '.explore-studio-post-grid',
  '@media(max-width:760px)',
  '@media(max-width:340px)',
  'prefers-reduced-motion:reduce',
]) assert.ok(mosaic.includes(selector), "Missing real mosaic behavior: " + selector);

assert.ok(packageJson.scripts["test:ui"].includes("test-live-content-mosaic.mjs"), "The new regression test must run in the UI suite");
console.log("PASS: real Blogger + Fediverse content mosaics, visibility-aware ten-minute mixing, route-safe refresh and full-width unified post cards, responsive media tiles.");
