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
