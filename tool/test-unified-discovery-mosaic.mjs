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
assert.ok(hashtags.includes('data-testid="hashtag-discovery-studio"'));
assert.ok(app.includes('page==="search"&&<section className="search-page-intro"'));
assert.ok(app.includes('className="search-result-groups"'));
assert.ok(app.includes('className="search-media-results"'));
assert.ok(app.includes('onClick={()=>openHashtag(tag)}'), "Search hashtag result must keep its existing interactive route");
assert.ok(app.includes('data-search-result="page"'), "Search Page deep links must remain interactive");
assert.ok(css.includes("@media(max-width:760px)") && css.includes("@media(max-width:430px)"), "Mosaic must cover tablet and narrow mobile layouts");
console.log("Unified discovery mosaic contract passed: Trending, Hashtags and Search share one responsive theme layer without replacing their data, privacy or navigation owners.");
