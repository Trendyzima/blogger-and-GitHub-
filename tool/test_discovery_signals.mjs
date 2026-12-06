import assert from "node:assert/strict";
import { rankDiscoverySignals } from "../src/discovery-signals.ts";

const now = Date.parse("2026-12-06T12:00:00.000Z");
const ago = (days) => new Date(now - days * 86_400_000).toISOString();

{
  const result = rankDiscoverySignals(
    [
      { title: "Kenya community builders", labels: ["Kenya", "#Kenya", "Community"], published: ago(1) },
      { title: "More Kenya community stories", labels: ["kenya", "Learning"], published: ago(2) },
    ],
    now,
  );
  const kenya = result.tags.find((item) => item.tag.toLowerCase() === "kenya");
  assert.equal(kenya?.count, 2, "duplicate labels in one post must count once");
  assert.ok(result.topics.some((item) => item.term === "kenya"));
}

{
  const posts = [
    ...Array.from({ length: 4 }, () => ({
      title: "Archive photography notes",
      labels: ["Archive"],
      published: ago(20),
    })),
    ...Array.from({ length: 2 }, () => ({
      title: "Fresh robotics discussion",
      labels: ["Robotics"],
      published: ago(1),
    })),
  ];
  const result = rankDiscoverySignals(posts, now);
  assert.equal(result.tags[0]?.tag, "Robotics", "recent signals should outrank older raw volume");
  assert.equal(result.topics.find((item) => item.term === "robotics")?.rising, true);
}

{
  const result = rankDiscoverySignals(
    [{ title: "One quiet update", labels: [], published: ago(1) }],
    now,
  );
  assert.equal(result.topics.find((item) => item.term === "quiet")?.rising, false);
  assert.ok(!result.topics.some((item) => item.term === "one"), "stop words must be excluded");
}

{
  const result = rankDiscoverySignals(
    [{ title: "Unicode café topic 123", labels: ["#Café"], published: "not-a-date" }],
    now,
  );
  assert.equal(result.tags[0]?.tag, "Café");
  assert.ok(result.topics.some((item) => item.term === "café"));
  assert.equal(rankDiscoverySignals([], now).tags.length, 0);
}

console.log("Discovery signal ranking tests passed.");
