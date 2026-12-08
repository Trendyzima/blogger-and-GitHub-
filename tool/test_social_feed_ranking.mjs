import assert from "node:assert/strict";
import { explainSocialFeedItem, rankSocialFeed } from "../src/social-feed-ranking.ts";

const now = Date.parse("2026-12-08T09:00:00.000Z");
const ago = (hours) => new Date(now - hours * 3_600_000).toISOString();

const posts = [
  { id: "unrelated", title: "A fresh unrelated update", labels: ["Music"], published: ago(1), authorKey: "https://example.net/unrelated" },
  { id: "followed-author", title: "A followed creator's update", labels: ["Travel"], published: ago(48), authorKey: "https://example.net/followed" },
  { id: "followed-topic", title: "A topic I chose", labels: ["Technology"], published: ago(12), authorKey: "https://example.net/other" },
  { id: "federated-following", title: "A followed network post", labels: ["Culture"], published: ago(24), authorKey: "https://social.example/@me", personalized: true },
];
const ranked = rankSocialFeed(posts, {
  now,
  followedAuthors: ["https://example.net/followed"],
  followedTopics: ["#technology"],
});
assert.equal(ranked[0].id, "followed-author", "explicit author follow outweighs modest recency differences");
assert.ok(ranked.findIndex((post) => post.id === "followed-topic") < ranked.findIndex((post) => post.id === "unrelated"), "followed topics personalize the feed");
assert.ok(ranked.findIndex((post) => post.id === "federated-following") < ranked.findIndex((post) => post.id === "unrelated"), "federated personalized signal receives a modest boost");
assert.deepEqual(rankSocialFeed([], { now }), []);

const viral = rankSocialFeed([
  { id: "viral", title: "Viral", labels: [], published: ago(100), likes: 1000000, reposts: 1000000 },
  { id: "ordinary", title: "Ordinary", labels: [], published: ago(1) },
], { now });
assert.equal(viral[0].id, "ordinary", "engagement is capped and cannot swamp freshness or relevance");
console.log("Personalized social feed ranking tests passed.");

const followed = posts.find((post) => post.id === "followed-author");
assert.ok(explainSocialFeedItem(followed, { now, followedAuthors: ["https://example.net/followed"] }).some((reason) => reason.includes("follow this creator")), "For You explanations disclose followed-author relevance");
const topicReason = explainSocialFeedItem(posts.find((post) => post.id === "followed-topic"), { now, followedTopics: ["technology"] });
assert.ok(topicReason.some((reason) => reason.includes("#Technology")), "For You explanations disclose followed-topic relevance");

const repeatedCreators = Array.from({ length: 6 }, (_, index) => ({
  id: `creator-${index}`, title: `Creator post ${index}`, labels: ["Technology"],
  published: ago(index), authorKey: "https://example.net/prolific",
}));
const diverse = rankSocialFeed([
  ...repeatedCreators,
  { id: "other-creator", title: "A different creator", labels: ["Technology"], published: ago(8), authorKey: "https://example.net/other" },
  { id: "other-topic", title: "A different topic", labels: ["Culture"], published: ago(9), authorKey: "https://example.net/third" },
], { now, maxPerAuthor: 2, maxPerTopic: 4 });
assert.equal(diverse.slice(0, 2).filter((post) => post.authorKey === "https://example.net/prolific").length, 2, "creator diversity caps repeated authors in the visible lead positions");
assert.ok(diverse.findIndex((post) => post.id === "other-topic") < 5, "topic diversity gives other conversations a chance");
const preferenceFiltered = rankSocialFeed([
  { id: "hidden-post", title: "Not interested", labels: ["Music"], published: ago(1), authorKey: "https://example.net/a" },
  { id: "muted-topic", title: "Muted topic", labels: ["Politics"], published: ago(2), authorKey: "https://example.net/b" },
  { id: "watched-author", title: "A creator I watch", labels: ["Culture"], published: ago(20), authorKey: "https://example.net/c" },
], { now, notInterestedIds: ["hidden-post"], mutedTopics: ["politics"], watchedAuthors: ["https://example.net/c"] });
assert.deepEqual(preferenceFiltered.map((post) => post.id), ["watched-author"], "negative feedback and muted topics are excluded while watch history is eligible");
const watchedBoost = rankSocialFeed([
  { id: "fresh", title: "Fresh", labels: [], published: ago(1), authorKey: "https://example.net/fresh" },
  { id: "watched", title: "Watched creator", labels: [], published: ago(10), authorKey: "https://example.net/watched" },
], { now, watchedAuthors: ["https://example.net/watched"] });
assert.equal(watchedBoost[0].id, "watched", "watch history contributes a bounded personalization signal");
{
  const mutedAcrossSignals = rankSocialFeed([
    { id: "muted-author", title: "A normal update", labels: ["Culture"], published: ago(1), authorKey: "https://example.net/muted" },
    { id: "muted-title", title: "A crypto investment promotion", labels: ["Business"], published: ago(2), authorKey: "https://example.net/other" },
    { id: "allowed", title: "A community update", labels: ["Community"], published: ago(3), authorKey: "https://example.net/allowed" },
  ], { now, mutedAuthors: ["https://example.net/muted"], mutedTopics: ["crypto investment"] });
  assert.deepEqual(mutedAcrossSignals.map((post) => post.id), ["allowed"], "muted creators and keyword phrases in titles are excluded");
}
{
  const shortMuteDoesNotOvermatch = rankSocialFeed([
    { id: "party", title: "A community party announcement", labels: ["Community"], published: ago(1), authorKey: "https://example.net/party" },
  ], { now, mutedTopics: ["art"] });
  assert.equal(shortMuteDoesNotOvermatch.length, 1, "muted phrases use word boundaries rather than substring matches");
}
console.log("Negative feedback, watch-history affinity and creator/topic diversity regressions passed.");
