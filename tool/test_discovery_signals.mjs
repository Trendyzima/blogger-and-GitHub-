import assert from "node:assert/strict";
import { rankDiscoverySignals, suggestComposerHashtags } from "../src/discovery-signals.ts";

const now = Date.parse("2026-12-06T12:00:00.000Z");
const ago = (days) => new Date(now - days * 86_400_000).toISOString();

{
  const result = rankDiscoverySignals([
    { title: "Kenya community builders", labels: ["Kenya", "#Kenya", "Community"], published: ago(1) },
    { title: "More Kenya community stories", labels: ["kenya", "Learning"], published: ago(2) },
  ], now);
  const kenya = result.tags.find((item) => item.tag.toLowerCase() === "kenya");
  assert.equal(kenya?.count, 2, "duplicate labels in one post count once");
  assert.ok(result.topics.some((item) => item.term === "kenya"));
  assert.equal(result.places.find((item) => item.place === "Kenya")?.count, 2);
}

{
  const posts = [
    ...Array.from({ length: 4 }, () => ({ title: "Archive photography notes", labels: ["Archive"], published: ago(20) })),
    ...Array.from({ length: 2 }, () => ({ title: "Fresh robotics discussion", labels: ["Robotics"], published: ago(1) })),
  ];
  const result = rankDiscoverySignals(posts, now);
  assert.equal(result.tags[0]?.tag, "Robotics", "recent signals outrank older raw volume");
  assert.equal(result.topics.find((item) => item.term === "robotics")?.rising, true);
}

{
  const posts = [
    { title: "Nairobi startup founders meet", labels: ["Technology"], published: ago(1) },
    { title: "Nairobi startup funding grows", labels: ["Business"], published: ago(2) },
    { title: "Kampala startup community", labels: ["Uganda"], published: ago(2) },
  ];
  const result = rankDiscoverySignals(posts, now);
  assert.equal(result.places.find((item) => item.place === "Nairobi")?.count, 2);
  assert.equal(result.places.find((item) => item.place === "Kampala")?.region, "Uganda");
  assert.ok(result.topics.some((item) => item.term === "startup founders" && item.phrase));
  assert.ok(result.topics.some((item) => item.term === "startup funding" && item.phrase));
  assert.ok(!result.topics.some((item) => item.term === "startup and"), "stop words must break phrase candidates");
}

{
  const posts = [
    { title: "Wakulima wanazungumza kuhusu biashara na teknolojia", labels: ["Kenya"], published: ago(1) },
    { title: "Biashara na teknolojia kwa vijana", labels: ["Kenya"], published: ago(2) },
  ];
  const result = rankDiscoverySignals(posts, now);
  assert.ok(result.topics.some((item) => item.term === "biashara"));
  assert.ok(!result.topics.some((item) => item.term === "kuhusu"));
  assert.ok(!result.topics.some((item) => item.term === "teknolojia kwa"));
  assert.ok(result.topics.some((item) => item.term === "biashara na teknolojia") === false, "phrases must not bridge stop words");
}

{
  const base = [{ title: "Kenya community innovation", labels: ["Kenya"], published: ago(1) }];
  const ordinary = rankDiscoverySignals(base, now);
  const personalized = rankDiscoverySignals([{ ...base[0], personalized: true, source: "federation" }], now);
  assert.equal(personalized.tags[0]?.count, ordinary.tags[0]?.count, "personalization must not inflate public volume");
  assert.ok(personalized.tags[0]?.score > ordinary.tags[0]?.score, "followed-network posts receive a modest ranking boost");
  assert.ok(personalized.topics.find((item) => item.term === "kenya")?.score > ordinary.topics.find((item) => item.term === "kenya")?.score);
}

{
  const result = rankDiscoverySignals(
    [{ title: "One quiet update", labels: [], published: ago(1) }],
    now,
  );
  assert.equal(result.topics.find((item) => item.term === "quiet")?.rising, false);
  assert.ok(!result.topics.some((item) => item.term === "one"));
  assert.deepEqual(rankDiscoverySignals([], now), { tags: [], topics: [], places: [] });
}

{
  const result = rankDiscoverySignals(
    [{ title: "Unicode café topic 123", labels: ["#Café"], published: "not-a-date" }],
    now,
  );
  assert.equal(result.tags[0]?.tag, "Café");
  assert.ok(result.topics.some((item) => item.term === "cafe"));
  assert.equal(result.places.length, 0);
  const labelPlace = rankDiscoverySignals(
    [{ title: "Community discussion", labels: ["Nairobi", "Kenya"], published: ago(1) }],
    now,
  );
  assert.equal(labelPlace.places.find((item) => item.place === "Nairobi")?.count, 1, "public Blogger labels may provide place signals");
}


{
  const posts = [
    { title: "Kenya builders", labels: ["Kenya", "Technology"], published: ago(1) },
    { title: "Kenya community", labels: ["Kenya", "Learning"], published: ago(2) },
  ];
  const suggestions = suggestComposerHashtags(posts, ["#kenya"]);
  assert.ok(!suggestions.some((item) => item.tag.toLowerCase() === "kenya"), "already selected tags must be excluded case-insensitively");
  assert.ok(suggestions.some((item) => item.tag === "Technology"));
  assert.ok(suggestions.some((item) => item.tag === "Learning"));
  assert.equal(suggestComposerHashtags(posts, [], 1).length, 1, "suggestion count must respect its limit");
  assert.deepEqual(suggestComposerHashtags(posts, ["Kenya", "technology", "Learning"]), []);
}

console.log("Discovery ranking, phrase clustering, Swahili filtering and public place signal tests passed.");
