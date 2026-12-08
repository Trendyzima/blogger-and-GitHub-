import assert from "node:assert/strict";
import { rankTrendingVelocity } from "../src/trending-velocity.ts";

const now = Date.parse("2026-12-08T12:00:00Z");
const posts = [
  ...[1, 2, 3, 4].map((n) => ({ id: "new-" + n, title: "Nairobi clean energy", labels: ["Clean Energy"], published: new Date(now - n * 3_600_000).toISOString(), authorKey: "creator-" + n })),
  ...[1, 2].map((n) => ({ id: "old-" + n, title: "Clean energy update", labels: ["Clean Energy"], published: new Date(now - (30 + n) * 3_600_000).toISOString(), authorKey: "older-" + n })),
  ...[1, 2, 3].map((n) => ({ id: "stale-" + n, title: "Football match", labels: ["Football"], published: new Date(now - (10 + n) * 86_400_000).toISOString(), authorKey: "sports-" + n })),
];
const ranked = rankTrendingVelocity(posts, { now, minimumPosts: 3, minimumAuthors: 2 });
const clean = ranked.find((item) => item.topic === "clean energy");
assert.ok(clean, "label phrases are ranked");
assert.equal(clean.currentPosts, 4);
assert.equal(clean.previousPosts, 2);
assert.equal(clean.uniqueAuthors, 4);
assert.equal(clean.rising, true);
assert.equal(clean.emerging, true);
assert.ok(!ranked.some((item) => item.topic === "football"), "stale topics do not enter current trends");
assert.deepEqual(rankTrendingVelocity(posts, { now }), rankTrendingVelocity(posts, { now }), "ranking is deterministic");
assert.equal(rankTrendingVelocity(posts, { now, minimumAuthors: 5 }).find((item) => item.topic === "clean energy")?.emerging, false);

{
  const boundary = rankTrendingVelocity([
    { id: "a", title: "Clean and renewable energy", labels: [], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "b", title: "Clean and renewable future", labels: [], published: new Date(now - 2_000).toISOString(), authorKey: "two" },
    { id: "c", title: "Clean and renewable power", labels: [], published: new Date(now - 3_000).toISOString(), authorKey: "three" },
  ], { now, minimumPosts: 2, minimumAuthors: 2 });
  assert.ok(!boundary.some((item) => item.topic === "clean renewable"), "phrases must not bridge stop words");
}
{
  const duplicate = rankTrendingVelocity([
    { id: "same", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "same", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "second", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 2_000).toISOString(), authorKey: "two" },
  ], { now, minimumPosts: 2, minimumAuthors: 2 });
  assert.equal(duplicate.find((item) => item.topic === "creator economy")?.currentPosts, 2, "duplicate IDs count once");
}
{
  const crossSourceDuplicate = rankTrendingVelocity([
    { id: "local-1", source: "local", url: "https://example.test/posts/1#top", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "remote-1", source: "federation", url: "https://example.test/posts/1", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "remote-2", source: "federation", url: "https://remote.example/posts/2", title: "Creator economy", labels: ["Creator economy"], published: new Date(now - 2_000).toISOString(), authorKey: "two" },
  ], { now, minimumPosts: 2, minimumAuthors: 2 });
  assert.equal(crossSourceDuplicate.find((item) => item.topic === "creator economy")?.currentPosts, 2, "canonical URL identity suppresses cross-source duplicates");
}

{
  const accented = rankTrendingVelocity([
    { id: "accent-1", title: "Café technology", labels: ["Café technology"], published: new Date(now - 1_000).toISOString(), authorKey: "one" },
    { id: "accent-2", title: "Cafe technology", labels: ["Cafe technology"], published: new Date(now - 2_000).toISOString(), authorKey: "two" },
  ], { now, minimumPosts: 2, minimumAuthors: 2 });
  assert.equal(accented.find((item) => item.topic === "cafe technology")?.currentPosts, 2, "Unicode accents normalize consistently");
}
console.log("trending velocity tests passed");
