import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/explore-studio.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/explore-studio.css", import.meta.url), "utf8");
const destination = readFileSync(new URL("../src/home-feature-mosaic.tsx", import.meta.url), "utf8");
const destinationStyles = readFileSync(new URL("../src/home-feature-mosaic.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

for (const token of [
  'data-testid="explore-studio"',
  'id: "for-you"',
  'id: "fresh"',
  'id: "visual"',
  'id: "conversations"',
  'aria-label="Search discovery posts and creators"',
  "setActiveTopic",
  "visibleCreators.map",
  "visibleTrends.map",
  "People worth following",
  "Conversations gaining momentum",
  "Reset discovery",
]) assert.ok(component.includes(token), `Explore Studio missing capability: ${token}`);
assert.ok(component.includes("React.useDeferredValue(query)"), "Expensive local discovery filtering must defer query work to keep typing responsive");
assert.ok(component.includes("onNavigate: (page: string, query?: string) => void"), "Explore must expose a typed route handoff for full-platform search");
assert.ok(component.includes("Search all Testagram") && component.includes("onNavigate(\"search\", text)"), "Explore search must offer a direct path to the full server-backed search index");
assert.ok(app.includes("setQuery(q)") && app.includes("buildTestagramHash({page:\"search\",params:{q}}"), "Explore global search must preserve the query in the shareable search route");
assert.ok(styles.includes(".explore-studio-search-form") && styles.includes("@media(max-width:560px)"), "Global search action must remain usable on narrow mobile screens");

assert.ok(app.includes('const ExploreStudio=React.lazy(()=>import("./explore-studio")'), "Explore is loaded as a route-level chunk");
assert.ok(component.includes("initialCategory?: ExploreCategory;") && component.includes("setCategory(initialCategory)"), "Explore must support deep-linked News and Sports route presets");
assert.ok(component.includes("const onLoadMoreRef = React.useRef(onLoadMore)") && component.includes("onLoadMoreRef.current = onLoadMore"), "Explore must keep the latest pagination callback without rebuilding its observer on every parent render");
assert.ok(component.includes('typeof IntersectionObserver === "undefined"') && component.includes("Load more discoveries"), "Explore must provide a manual pagination fallback when IntersectionObserver is unavailable");
assert.ok(component.includes("let requested = false") && component.includes("!requested && entries.some(entry => entry.isIntersecting)"), "Each observer instance must trigger at most one page request");
assert.ok(app.includes('page==="news"?"news":page==="sports"?"sports":"explore"'), "News and Sports routes must reuse the unified Explore Studio");
assert.match(app, /<ExploreStudio\b[^>]*posts=\{explorePosts\}/, "Explore must receive the unified posts while preserving API-aware props");
assert.ok(app.includes("publicTopicTrends.map(topic=>topic.tag") && app.includes("rankDiscoveryTopics("), "Explore topic chips prioritize global public trend ranking before the long tail");
assert.ok(component.includes("maxPerAuthor: 2") && component.includes("maxPerTopic: 4") && component.includes("maxPerSource: 10"), "Explore applies creator, topic and source diversity limits");
assert.ok(app.includes("creators={profiles} trends={trendingTags}"));
assert.ok(app.includes("onOpenCreator={openProfile}"));
assert.ok(component.includes("rankSocialFeed") && component.includes("maxPerAuthor: 2") && component.includes("maxPerTopic: 4"), "Explore For You and Visual discovery must apply creator/topic diversity ranking");
assert.ok(component.includes("followedAuthors") && component.includes("mutedAuthors") && component.includes("notInterestedIds"), "Explore ranking must respect follows, mutes and not-interested feedback");
assert.ok(app.includes("posts={explorePosts}") && app.includes("followedAuthors={followingProfiles}") && app.includes("followedTopics={topics.filter") && app.includes("mutedTopics={mutedKeywords}") && app.includes("notInterestedIds={notInterestedIds}"), "Explore must consume the shared public inventory with the viewer's discovery preferences");
const exploreRouteStart = app.indexOf('(page==="explore"||page==="news"||page==="sports")&&<DeferredSectionBoundary');
const exploreRouteEnd = app.indexOf("</DeferredSectionBoundary>", exploreRouteStart);
const exploreStudioStart = app.indexOf("<ExploreStudio ", exploreRouteStart);
assert.ok(exploreRouteStart >= 0 && exploreStudioStart > exploreRouteStart && exploreStudioStart < exploreRouteEnd, "Explore must render its unified discovery studio inside the lazy route boundary");
assert.equal([...app.matchAll(/<ExploreStudio\b/g)].length, 1, "Explore must mount one unified discovery studio");
assert.ok(app.includes('const HomeDiscovery=React.lazy(()=>import("./home-discovery")'), "Complementary HomeDiscovery must remain independently lazy-loaded");
assert.match(app, /page==="explore"&&<DeferredSectionBoundary sectionName="Home discovery"[^]*?<HomeDiscovery\b/, "Explore must retain the complementary Home discovery modules");
assert.equal(app.split('page==="explore"&&<DeferredSectionBoundary').length - 1, 1, "Explore must retain its complementary Home discovery section");
assert.ok(app.includes('(page==="explore"||page==="news"||page==="sports")&&<DeferredSectionBoundary'), "Explore, News and Sports must share one discovery implementation");
assert.ok(app.includes('componentDidCatch(error:Error,info:React.ErrorInfo){console.error("[Testagram] Deferred section failed to render"'), "Lazy section failures must retain diagnostic details in the browser console");
assert.ok(!app.includes('label="Loading community creators"'), "Legacy duplicate creator panel must not render beside Explore Studio");
assert.ok(!app.includes("page===\"explore\"&&<section className=\"stories-panel\""), "Explore must not duplicate the Home stories row");
assert.ok(styles.includes("@media(max-width:760px)"), "Explore Studio must have a mobile layout");
assert.ok(styles.includes("grid-template-columns:repeat(4"), "Explore Studio should use a responsive visual grid");

console.log("Explore Studio contract passed: search, topic filters, For You/Fresh/Visual/Communities views, directories and responsive layout.");

for (const token of [
  'hasMore: boolean;',
  'loadingMore: boolean;',
  'loadMoreSentinelRef',
  'new IntersectionObserver',
  'rootMargin: "900px 0px"',
  'gridEntries.map((entry)',
  'entry.post.images?.[0]',
  'data-testid="explore-pagination"',
  'Retry loading discoveries',
  'explore-studio-skeleton-grid',
]) assert.ok(component.includes(token), `Explore infinite discovery missing: ${token}`);
assert.ok(app.includes('hasMore={feedHasMore||federatedFeedHasMore} loadingMore={feedLoadingMore} loadError={feedLoadError}'), "Explore pagination must continue while either Blogger or federation has another page");
assert.ok(app.includes('page==="explore"||page==="news"||page==="sports")&&federatedFeedHasMore'), "Explore must request subsequent federated discovery pages as well as Blogger pages");
assert.ok(app.includes('(page==="explore"||page==="news"||page==="sports")&&<DeferredSectionBoundary') && app.includes('hasMore={feedHasMore||federatedFeedHasMore}'), "Explore remains inside the route-level lazy boundary while its feed paginates");
assert.ok(app.includes('onLoadMore={()=>{setFeedLoadError(false);void loadMoreFeed()}}'));
assert.ok(styles.includes('.explore-studio-post-play'));
assert.ok(styles.includes('@media(prefers-reduced-motion:reduce)'));
console.log("Explore Studio upgrade contract passed: independent infinite pagination, media-first cards, loading/retry states and responsive accessibility.");

assert.ok(component.includes("communities.map((item)"), "Explore directory must show every supplied community");
assert.ok(component.includes("questions.map((item)"), "Explore directory must show every supplied question");
assert.ok(component.includes("pages.map((item)"), "Explore directory must show every supplied publication");
assert.ok(!component.includes("visiblePosts.slice(0, 12)"), "Explore must not cap discovery at twelve posts");

assert.ok(app.includes('{page!=="post"&&page!=="desk"&&page!=="explore"&&page!=="news"&&page!=="sports"&&<>'), "Explore, News and Sports must use their own page headers instead of the Home toolbar");
assert.ok(app.includes('{page!=="post"&&page!=="explore"&&page!=="news"&&page!=="sports"&&page!=="desk"&&<> <div className="topic-chips">'), "Explore, News, Sports and Social Desk must not duplicate the Home topic filter rail");
assert.ok(component.includes("onFollowCreator") && component.includes("explore-studio-creator-follow"), "Creator discovery must expose a separate, working follow action");
assert.ok(component.includes("aria-pressed={following}"), "Creator follow state must be accessible and reflect the shared follow graph");
assert.ok(app.includes("onFollowCreator={toggleSuggestedCreatorFollow}"), "Explore creator follows must use the authoritative Testagram follow API");

const exploreSource = component;
for (const category of ['Explore', 'Trending', 'News', 'Sports', 'Entertainment']) {
  assert.ok(exploreSource.includes('>' + category + '<') || exploreSource.includes('>' + category + ' '), `missing ${category} discovery tab`);
}
assert.match(exploreSource, /categoryTerms/);
assert.match(exploreSource, /matchesCategory/);
assert.ok(component.includes('normalize(searchBodyText([post.title || "", post.html || ""].join(" "))).includes(normalize(activeTopic))'), "Explore topic chips must match topic mentions in Blogger post bodies, not only titles and labels");
assert.ok(component.includes("Number.isFinite(aTime) ? aTime : 0") && component.includes("safeBTime - safeATime || a.post.url.localeCompare(b.post.url)"), "Fresh discovery must handle invalid timestamps deterministically");
assert.match(exploreSource, /data-category=\{category\}/);
console.log('Explore category navigation contract passed: Explore, Trending, News, Sports and Entertainment filters are present.');

for (const token of [
  'COMMUNITY NEWS DESK',
  'WHAT\'S HAPPENING',
  'Today’s news',
  'Trending in sports',
  'Trending in entertainment',
  'The latest stories and public conversations',
  'not an independently verified newswire',
  'LEAD STORY',
  'LATEST DISCUSSIONS',
  'discoveryEntrySource',
  'discoveryEntryImage',
  'discoveryEntryHasVideo',
  'explore-studio-news-lead',
  'explore-studio-news-row',
  'explore-studio-today-news',
  'explore-studio-category-trends',
  'public posts in this loaded window',
]) assert.ok(component.includes(token), 'Explore category desk missing: ' + token);
assert.ok(styles.includes('.explore-studio-post-grid[data-category=\"sports\"]') && styles.includes('.explore-studio-post-grid[data-category=\"entertainment\"]'), 'Sports and Entertainment must have distinct media layouts');
assert.ok(styles.includes('.explore-studio-news-lead'), 'News lead must have a dedicated responsive editorial layout');
assert.ok(styles.includes('.explore-studio-today-news') && styles.includes('.explore-studio-category-trends'), 'Explore home and category topic rails must have dedicated styles');
assert.ok(styles.includes('.explore-studio-news-row'), 'News conversations must have compact source-attributed rows');
assert.ok(styles.includes('@media(max-width:600px)'), 'News desk must have a narrow mobile layout');
assert.ok(component.includes('FEDIVERSE · ORIGINAL SERVER'), 'Federated items must retain original-server attribution');
assert.ok(component.includes('BLOGGER · TESTAGRAM'), 'Blogger items must retain canonical source attribution');
assert.ok(component.includes('gridEntries = categorySpotlight') && component.includes('visibleEntries.slice(4)'), 'Category lead and recent rows must not be duplicated in the remaining media grid');
assert.ok(component.includes('todayNewsEntries') && component.includes('WHAT\'S HAPPENING'), 'Explore home must preview real public news conversations');
assert.ok(component.includes('categoryTrends') && component.includes('Trending in sports') && component.includes('Trending in entertainment'), 'Sports and Entertainment must surface real matching topic momentum');
assert.ok(component.includes('explore-studio-category-desk-'), 'News, Sports and Entertainment must share the source-attributed editorial desk pattern');
assert.ok(component.includes('onNavigate("explore")') && component.includes('setCategory(initialCategory); setMode(initialCategory === "explore" ? "for-you" : "fresh")'), 'Returning to Explore must navigate to the shared Explore route and restore the For you discovery mix');
assert.ok(component.indexOf('todayNewsEntries.length') < component.indexOf('explore-studio-trend-strip'), 'Explore news preview must appear before trends and creator discovery');
assert.ok(component.indexOf('categoryIntro && mode') < component.indexOf('explore-studio-trend-strip'), 'Editorial category desk must appear before trend and creator modules');
console.log('Explore editorial category contract passed: attributed News lead, recent conversations, image/video previews, transparent sourcing and mobile layout.');

assert.ok(component.includes("ExploreDestinationDirectory"), "Explore must render the moved navigation directory");
assert.ok(component.includes('isModerator = false'), "Explore must preserve role-aware moderation visibility");
assert.ok(component.includes('data-testid="explore-studio"'));
assert.ok(styles.includes(".explore-studio .explore-destination-directory"), "Destination directory must inherit Explore styling");
console.log("Explore destination directory contract passed: community, personal and creator destinations are moved off Home and evenly grouped in Explore.");

for (const token of ["from:handle", "has:video", "since:YYYY-MM-DD", "matchesAdvancedSearch(search", "parseAdvancedSearchQuery(deferredQuery)", 'source: "federation"', 'source: "blogger"']) assert.ok(component.includes(token), "Explore advanced search integration missing: " + token);
assert.ok(component.includes("mentions: searchMentions(bodyText)") && component.includes("tags: [...(post.labels || []), ...searchHashtags(bodyText)]"), "Search mentions and hashtags must come from visible post content");
assert.ok(component.includes('hasLink: hasContentLink(post.html || "")') && component.includes("hasLink: hasContentLink(bodyText)"), "has:link must inspect post content, not author profile URLs");
assert.ok(component.includes("author: post.author,") && component.includes("author: post.handle || post.author,"), "from:handle must use creator identity, not profile URL text");
assert.ok(!component.includes('post.authorUrl || "", post.html || ""') && !component.includes('post.actorUrl || "", ...(post.labels || [])'), "Searchable text must not be polluted by profile URLs");

assert.ok(component.includes('parsedSearch.invalid.length > 0') && component.includes('role="alert"'), "Invalid advanced-search filters must be announced accessibly");
assert.ok(component.includes("hasAudio:") && component.includes("hasDocument:"), "Explore must classify safe audio and document attachments for search");
assert.ok(component.includes("has:media|image|video|audio|document|link"), "Explore must document audio and document search operators");
assert.ok(component.includes('aria-live="polite"') && component.includes("matching posts in the loaded discovery window"), "Search result counts must be announced and scope-qualified");
assert.ok(component.includes("/api/saved-searches") && component.includes("removeSavedSearch") && component.includes("saveCurrentSearch"), "Saved searches must use the authenticated Worker API");
assert.ok(component.includes("savedSearchBusy") && component.includes("savedSearchError"), "Saved search writes must expose busy and failure states");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
assert.ok(worker.includes('p==="/api/saved-searches"&&r.method==="GET"') && worker.includes('p==="/api/saved-searches"&&r.method==="POST"'), "Saved search API must expose authenticated list and create routes");
assert.ok(worker.includes('DELETE FROM user_saved_searches WHERE id=? AND user_id=?'), "Saved search deletion must be scoped to the authenticated owner");
assert.ok(schema.includes("UNIQUE(user_id, query_key)") && schema.includes("idx_user_saved_searches_user_updated"), "Saved search storage must enforce per-user deduplication and indexed listing");
console.log("Explore advanced search and saved-search persistence contract passed.");

assert.ok(component.includes("hasMedia: (post.attachments || []).some(item => Boolean(safeRemoteUrl(item.url)))"), "has:media must include every safe federated attachment, not only image/video previews");

assert.ok(component.includes("response.status === 404") && component.includes("signedIn && savedSearchAvailable"), "Saved-search UI must stay hidden until the deployed Worker exposes the API");

assert.match(component, /posts = Array\.isArray\(posts\) \? posts : \[\]/, "Explore must tolerate an unavailable or malformed post collection");
assert.match(component, /creators = Array\.isArray\(creators\) \? creators : \[\]/, "Explore must tolerate malformed creator suggestions");

assert.ok(styles.includes(".explore-studio-topics>.explore-studio-subhead>div{display:block;flex:1 1 auto;width:auto;min-width:0}"), "Mobile topic heading must retain a usable flex width instead of collapsing into a vertical word");
assert.ok(styles.includes("writing-mode:horizontal-tb") && styles.includes("white-space:nowrap"), "Topic chips must retain horizontal, single-line labels on narrow screens");
assert.ok(styles.includes("max-height:88px"), "Trend cards must not stretch into oversized vertical pills on mobile");
assert.ok(styles.includes("@media(max-width:360px)"), "Explore heading and topic controls must remain usable on very narrow devices");
console.log("Explore mobile layout regression contract passed: horizontal headings, compact topic chips and bounded trend cards.");

assert.ok(destination.includes("const [expanded, setExpanded] = React.useState(false)"), "The full destination directory must start collapsed so discovery content is not pushed below a navigation catalogue");
assert.ok(destination.includes("aria-expanded={expanded}") && destination.includes('aria-controls={expanded ? "explore-destination-groups" : undefined}'), "The destination directory toggle must expose accessible expanded state and its controlled region");
assert.ok(destination.includes("{expanded && <div className=\"explore-destination-groups\""), "Destination groups must only mount when the user expands the directory");
assert.ok(destinationStyles.includes(".explore-destination-directory.is-collapsed") && destinationStyles.includes("flex-direction:row"), "The collapsed destination directory must remain a compact mobile row");
console.log("Explore destination-directory contract passed: compact by default, accessible on-demand expansion.");

assert.ok(styles.includes("height: 36px !important") && styles.includes("max-height: 36px !important"), "Mobile topic chips must have a fixed compact height even when global card styles apply");
assert.ok(styles.includes("white-space: nowrap !important") && styles.includes("writing-mode: horizontal-tb !important"), "Mobile topic heading and chip labels must remain horizontal and unbroken");
assert.ok(styles.includes("grid-column: 1 / -1 !important"), "The topic section must span the full Explore content width on mobile");
