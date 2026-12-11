import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/explore-studio.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/explore-studio.css", import.meta.url), "utf8");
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

assert.ok(app.includes('import { ExploreStudio } from "./explore-studio"'));
assert.ok(app.includes("<ExploreStudio posts={explorePosts}"));
assert.ok(app.includes("publicTopicTrends.map(topic=>topic.tag") && app.includes("rankDiscoveryTopics("), "Explore topic chips prioritize global public trend ranking before the long tail");
assert.ok(component.includes("maxPerAuthor: 2") && component.includes("maxPerTopic: 4") && component.includes("maxPerSource: 10"), "Explore applies creator, topic and source diversity limits");
assert.ok(app.includes("creators={profiles} trends={trendingTags}"));
assert.ok(app.includes("onOpenCreator={openProfile}"));
assert.ok(component.includes("rankSocialFeed") && component.includes("maxPerAuthor: 2") && component.includes("maxPerTopic: 4"), "Explore For You and Visual discovery must apply creator/topic diversity ranking");
assert.ok(component.includes("followedAuthors") && component.includes("mutedAuthors") && component.includes("notInterestedIds"), "Explore ranking must respect follows, mutes and not-interested feedback");
assert.ok(app.includes("posts={explorePosts}") && app.includes("followedAuthors={followingProfiles}") && app.includes("followedTopics={topics.filter") && app.includes("mutedTopics={mutedKeywords}") && app.includes("notInterestedIds={notInterestedIds}"), "Explore must consume the shared public inventory with the viewer's discovery preferences");
assert.equal([...app.matchAll(/page===\"explore\"&&<ExploreStudio/g)].length, 1, "Explore must render one unified discovery studio");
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
  'rootMargin: "1000px 0px"',
  'visibleEntries.map((entry)',
  'entry.post.images?.[0]',
  'data-testid="explore-pagination"',
  'Retry loading discoveries',
  'explore-studio-skeleton-grid',
]) assert.ok(component.includes(token), `Explore infinite discovery missing: ${token}`);
assert.ok(app.includes('hasMore={feedHasMore} loadingMore={feedLoadingMore} loadError={feedLoadError}'));
assert.ok(app.includes('onLoadMore={()=>{setFeedLoadError(false);void loadMoreFeed()}}'));
assert.ok(styles.includes('.explore-studio-post-play'));
assert.ok(styles.includes('@media(prefers-reduced-motion:reduce)'));
console.log("Explore Studio upgrade contract passed: independent infinite pagination, media-first cards, loading/retry states and responsive accessibility.");

assert.ok(component.includes("communities.map((item)"), "Explore directory must show every supplied community");
assert.ok(component.includes("questions.map((item)"), "Explore directory must show every supplied question");
assert.ok(component.includes("pages.map((item)"), "Explore directory must show every supplied publication");
assert.ok(!component.includes("visiblePosts.slice(0, 12)"), "Explore must not cap discovery at twelve posts");

assert.ok(app.includes('{page!==\"explore\"&&<section className=\"feed-tabs home-category-tabs\"'), "Explore must not show unrelated Home feed tabs");
assert.ok(app.includes('{page!=="post"&&page!=="explore"&&<> <div className="topic-chips">'), "Explore must not duplicate its own topic filter rail");
assert.ok(component.includes("onFollowCreator") && component.includes("explore-studio-creator-follow"), "Creator discovery must expose a separate, working follow action");
assert.ok(component.includes("aria-pressed={following}"), "Creator follow state must be accessible and reflect the shared follow graph");
assert.ok(app.includes("onFollowCreator={toggleSuggestedCreatorFollow}"), "Explore creator follows must use the authoritative Testagram follow API");

const exploreSource = component;
for (const category of ['Explore', 'Trending', 'News', 'Sports', 'Entertainment']) {
  assert.ok(exploreSource.includes('>' + category + '<') || exploreSource.includes('>' + category + ' '), `missing ${category} discovery tab`);
}
assert.match(exploreSource, /categoryTerms/);
assert.match(exploreSource, /matchesCategory/);
assert.match(exploreSource, /data-category=\{category\}/);
console.log('Explore category navigation contract passed: Explore, Trending, News, Sports and Entertainment filters are present.');
