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
console.log("trending velocity tests passed");
