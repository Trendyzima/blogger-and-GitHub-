import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/social-desk.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/social-desk.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const directory = readFileSync(new URL("../src/home-feature-mosaic.tsx", import.meta.url), "utf8");
const actionCss = readFileSync(new URL("../src/action-hub.css", import.meta.url), "utf8");

test("mobile Social Desk stacks every column and prevents horizontal desktop-board clipping", () => {
  assert.ok(css.includes(".page-grid.is-social-desk .social-desk-columns{display:grid;grid-auto-flow:row"));
  assert.ok(css.includes("grid-template-columns:minmax(0,1fr)"));
  assert.ok(css.includes("overflow:visible") && css.includes("scroll-snap-type:none"));
  assert.ok(css.includes(".page-grid.is-social-desk .social-desk-column{width:100%;min-width:0;min-height:0;max-height:none"));
});

test("Social Desk excerpts remove Blogger ad-provider JavaScript instead of exposing it as post copy", () => {
  assert.ok(component.includes('querySelectorAll("script,style,iframe,object,embed,noscript,svg,form,ins,.adsbygoogle'));
  assert.ok(component.includes("AdProvider"));
  assert.ok(component.includes("window\\.AdProvider"));
  assert.ok(component.includes("googletag\\.cmd"));
});


test("mobile Action Hub launcher does not compete with the persistent create control", () => {
  assert.ok(actionCss.includes("@media(max-width:720px){.testagram-action-launcher{display:none}"));
  assert.ok(app.includes('className="mobile-create"'));
});

test("Social Desk offers nine useful timeline and activity column types", () => {
  for (const kind of ["home", "federation", "notifications", "trending", "saved", "saved-searches", "feeds", "communities", "questions"]) {
    assert.match(component, new RegExp('kind: "' + kind + '"'));
    assert.match(component, new RegExp('column.kind === "' + kind + '"'));
  }
});

test("Social Desk loads owner-scoped saved searches and runs them through the canonical search route", () => {
  assert.ok(component.includes('kind: "saved-searches"'));
  assert.ok(component.includes('/api/saved-searches'));
  assert.ok(component.includes('setSavedSearches(normalizeSavedSearches(data.searches))'));
  assert.ok(component.includes('column.kind === "saved-searches"'));
  assert.ok(component.includes('onOpenSavedSearch(search.query)'));
  assert.ok(app.includes('onOpenSavedSearch={search=>{const clean=search.trim();if(!clean)return;setQuery(clean);setSearchScope("all");setPage("search")'));
  assert.ok(app.includes('params:{q:clean,scope:"all"}'));
});

test("Social Desk supports account-scoped persistence and bounded layout", () => {
  assert.match(component, /testagram:social-desk:v1:/);
  assert.match(component, /MAX_COLUMNS = 8/);
  assert.match(component, /localStorage\.setItem\(storageKey/);
  assert.match(component, /readColumns\(storageKey\)/);
  assert.match(component, /resetLayout/);
});

test("Social Desk supports add, remove, accessible reorder and drag-and-drop", () => {
  assert.match(component, /Add a column/);
  assert.match(component, /addColumn/);
  assert.match(component, /removeColumn/);
  assert.match(component, /moveColumn/);
  assert.match(component, /onDragStart/);
  assert.match(component, /onDrop/);
  assert.match(component, /aria-label="Move left"/);
  assert.match(component, /aria-label="Move right"/);
  assert.match(component, /onOpenCommunity/);
  assert.match(component, /onOpenQuestion/);
});

test("Social Desk includes keyboard shortcuts and touch-friendly horizontal columns", () => {
  assert.match(component, /Alt\s*\+\s*Shift/);
  assert.match(component, /!event\.altKey \|\| !event\.shiftKey/);
  assert.match(css, /overflow-x:auto/);
  assert.match(css, /scroll-snap-type:x mandatory/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test("Social Desk is lazy-loaded and excluded from the single-column post renderer", () => {
  assert.match(app, /const SocialDesk=React\.lazy\(\(\)=>import\("\.\/social-desk"\)/);
  assert.match(app, /page==="desk"&&[\s\S]*?<SocialDesk/);
  assert.match(app, /page!=="desk"/);
  assert.match(directory, /page: "desk", label: "Social Desk"/, "Social Desk must be discoverable in Explore without interrupting Home");
  assert.match(app, /const shouldMixCommunityFeed=\(page==="home"\|\|page==="posts"\|\|page==="desk"\|\|page==="saved"/, "Social Desk must use the unified Blogger and Fediverse feed mixer");
  assert.match(app, /\(page==="profile"&&!!selectedProfile\)/, "Creator profiles must retain their own mixed federation timeline");
  assert.match(app, /page!=="home"&&page!=="desk"/, "Social Desk must use the same home feed ranking path");
});


test("Social Desk presents Blogger-backed publishing as native Testagram social content", () => {
  assert.ok(component.includes('"On Testagram"'));
  assert.ok(component.includes('Your unified social timeline'));
  assert.ok(component.includes('Your saved conversations'));
  assert.ok(!component.includes('"Blogger" : "Fediverse"'));
});

test("Social Desk uses creator identity and responsive social-media cards", () => {
  assert.ok(component.includes("social-desk-entry-avatar"));
  assert.ok(component.includes("bloggerPost?.images?.[0]"));
  assert.ok(css.includes(".social-desk-entry-avatar"));
  assert.ok(css.includes("aspect-ratio:16/10"));
  assert.ok(css.includes(".social-desk-column-body{max-height:unset;min-height:0;overflow:visible"));
});


test("Social Desk exposes truthful ranked-feed explanations for Blogger and federated entries", () => {
  assert.match(component, /entry: CommunityFeedEntry & \{ feedReason\?: string\[\] \}/);
  assert.match(component, /Why am I seeing this\?/);
  assert.match(component, /entry\.feedReason\.slice\(0, 6\)/);
  assert.match(component, /rankedEntry\?\.feedReason/);
  assert.match(css, /\.social-desk-feed-reason/);
  assert.match(app, /feedReason:explainSocialFeedItem/);
});

test("Social Desk cards expose the canonical post engagement loop", () => {
  for (const token of ["onLike", "onReply", "onRepost", "onShare", "reactionState", "repostState", "commentCounts", "aria-pressed", "onOpenCreator"]) {
    assert.ok(component.includes(token), "Missing social action wiring: " + token);
  }
  assert.ok(app.includes("onLike={toggleLike}"));
  assert.ok(app.includes("onReply={openComments}"));
  assert.ok(app.includes("onRepost={toggleRepost}"));
  assert.ok(app.includes("onShare={share}"));
  assert.ok(app.includes("onOpenCreator={openProfile}"));
});

test("Social Desk provides recent community highlights and creator discovery", () => {
  assert.ok(component.includes("Community highlights"));
  assert.ok(component.includes("creatorHighlights"));
  assert.ok(component.includes("creatorSuggestions"));
  assert.ok(component.includes("onCreatePost"));
  assert.ok(css.includes(".social-desk-stories"));
  assert.ok(css.includes(".social-desk-creators"));
});

test("Social Desk uses native Blogger playback only for verified direct Blogger video URLs", () => {
  assert.ok(component.includes("blogger.googleusercontent.com"));
  assert.ok(component.includes("bp.blogspot.com"));
  assert.ok(component.includes("playsInline"));
  assert.ok(component.includes("Open native video player"));
  assert.ok(!component.includes("youtube.com/embed"));
  assert.ok(!component.includes("youtube-nocookie.com"));
});

test("Social Desk does not automatically load remote Fediverse avatars or attachments", () => {
  assert.ok(component.includes("const authorImage = bloggerPost?.authorImage"));
  assert.ok(component.includes("Open conversation to view"));
  assert.ok(!component.includes("entry.post.avatarUrl"));
});

test("Social Desk engagement controls remain connected to Main's existing APIs", () => {
  assert.ok(app.includes('API_BASE+"/api/reactions"'));
  assert.ok(app.includes('API_BASE+"/api/reposts"'));
  assert.ok(app.includes('API_BASE+"/api/comments?postKey="'));
});

// Standard text sizing must survive the final mobile override cascade.
assert.match(css, /\.social-desk-entry-excerpt\s*\{font-size:14px;line-height:1\.6\}/);
assert.match(css, /\.social-desk-column-header h3\s*\{font-size:17px\}/);
assert.match(css, /\.social-desk-entry-actions>button,\.social-desk-entry-actions>span\s*\{font-size:13px\}/);

test("Social Desk refreshes notifications independently while visible", () => {
  assert.ok(component.includes("onRefreshNotifications"));
  assert.ok(component.includes("window.setInterval(refresh, 30000)"));
  assert.ok(component.includes('document.visibilityState !== "visible"'));
  assert.ok(component.includes('document.addEventListener("visibilitychange", refresh)'));
  assert.ok(app.includes("onRefreshNotifications={refreshNotifications}"));
  assert.ok(component.includes("LIVE · 30s updates"));
});
