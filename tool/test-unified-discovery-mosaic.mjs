import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = read("src/main.tsx");
const css = read("src/unified-discovery-mosaic.css");
const trending = read("src/trending-discovery.tsx");
const hashtags = read("src/hashtag-discovery.tsx");

assert.match(app, /import "\.\/unified-discovery-mosaic\.css";/, "Shared mosaic stylesheet must be loaded");
assert.ok(app.indexOf('import "./unified-discovery-mosaic.css";') > app.indexOf('import "./world-class-experience.css";'), "Mosaic overrides must load after the shared theme");
for (const selector of [
  ".trending-topic-list", ".trending-topic-card:nth-child(5n+1)",
  ".hashtag-topic-grid", ".hashtag-topic-card:nth-child(7n+1)",
  ".search-result-groups", ".search-media-results>.media-grid",
  ".search-quick-topics", ":focus-visible", "prefers-reduced-motion:reduce",
  "data-theme=dark"
]) assert.ok(css.includes(selector), "Missing unified discovery treatment: " + selector);

assert.ok(trending.includes('data-testid="trending-discovery"'));
assert.ok(trending.includes("onRefresh") && trending.includes("refreshing"), "Trending should expose shared refresh state");
assert.ok(trending.includes("mediaPreviews") && trending.includes("trending-topic-media"), "Trending topics should surface real post media previews");
assert.ok(trending.includes("Catching up with the community"), "Trending should communicate active refresh state");
assert.ok(hashtags.includes("onRefresh") && hashtags.includes("refreshing"), "Hashtag discovery should expose shared refresh state");
assert.ok(hashtags.includes("Find your next rabbit hole."), "Hashtag discovery should invite exploration");
assert.ok(hashtags.includes("hashtag-topic-signal") && hashtags.includes("item.previous"), "Hashtag tiles should show an honest recent-activity pulse");
assert.ok(hashtags.includes("hashtag-remote-post") && hashtags.includes("mediaType.startsWith(\"image/\")"), "Hashtag conversations should preview eligible public Fediverse media");
assert.ok(app.includes('const livePages=["home","posts","saved","explore","hashtags","trending","search"]') && app.includes("Math.floor(Date.now()/600000)") && app.includes("syncVisibleMixWindow") && app.includes('document.addEventListener("visibilitychange",syncVisibleMixWindow)') && app.includes('window.addEventListener("focus",syncVisibleMixWindow)'), "Discovery pages should share the event-driven ten-minute refresh window");
assert.ok(app.includes("refreshing={refreshing}"), "Discovery surfaces should share refresh state");
assert.ok(app.includes("searchRefreshKey") && app.includes("setSearchRefreshKey"), "Unified Search must refresh its own API results, not only the shared feed");
assert.ok(app.includes("search-refresh-button") && app.includes("↻ Refresh results"), "Search should offer a visible manual refresh action");
assert.ok(app.includes("[page,query,accountUser?.id,searchRefreshKey,routeRevision]"), "Search refreshes, query changes and browser history restoration must rerun the active query");
assert.ok(!app.includes("[page,query,searchScope,accountUser?.id,searchRefreshKey,routeRevision]"), "Category tabs must filter the already-loaded results without clearing and refetching them");
assert.ok(css.includes(".search-summary-actions"), "Search refresh controls should use the shared discovery styling");
assert.ok(hashtags.includes('data-testid="hashtag-discovery-studio"'));
assert.ok(app.includes('page==="search"&&<section className="search-page-intro"'));
assert.ok(app.includes('className="search-result-groups"'));
assert.ok(app.includes('className="search-media-results"'));
assert.ok(app.includes('onClick={()=>openHashtag(tag)}'), "Search hashtag result must keep its existing interactive route");
assert.ok(app.includes('data-search-result="page"'), "Search Page deep links must remain interactive");
assert.ok(css.includes("@media(max-width:760px)") && css.includes("@media(max-width:430px)"), "Mosaic must cover tablet and narrow mobile layouts");
console.log("Unified discovery mosaic contract passed: Trending, Hashtags and Search share one responsive theme layer without replacing their data, privacy or navigation owners.");
