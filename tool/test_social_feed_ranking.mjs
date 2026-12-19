import assert from "node:assert/strict";
import { explainSocialFeedItem, rankSocialFeed } from "../src/social-feed-ranking.ts";
import { rankCommunityPulse } from "../src/community-intelligence.ts";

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
console.log("Public visitor and personalized social feed ranking tests passed.");

// Public For You ranking is available without an authenticated account.
// The baseline uses public recency, engagement and diversity; account signals are optional.
const publicVisitorFeed = rankSocialFeed([
  { id: "public-fresh", title: "A fresh public community story", labels: ["Kenya"], published: ago(1), likes: 2, sourceKey: "blogger" },
  { id: "public-older", title: "An older public community story", labels: ["Culture"], published: ago(24), likes: 5, sourceKey: "federation" },
  { id: "public-fresh-two", title: "Another fresh public community story", labels: ["Technology"], published: ago(2), sourceKey: "blogger" },
], { now, maxPerAuthor: 2, maxPerTopic: 4, maxPerSource: 6 });
assert.equal(publicVisitorFeed.length, 3, "anonymous visitors receive the public discovery inventory");
assert.equal(rankSocialFeed([{ id: "public-a", title: "Public A", labels: [], published: ago(1) }, { id: "public-b", title: "Public B", labels: [], published: ago(2) }], { now }).length, 2, "public ranking has no sign-in prerequisite");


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
console.log("Negative feedback, watch-history affinity and creator/topic diversity regressions passed.");
const aiSemantic = rankSocialFeed([
  { id: "semantic", title: "How machine learning supports local farmers", labels: [], aiTopics: ["Agricultural AI", "Food systems"], published: ago(18) },
  { id: "unrelated-semantic", title: "A fresh music update", labels: [], aiTopics: ["Music"], published: ago(1) },
], { now, followedTopics: ["agricultural ai"] });
assert.equal(aiSemantic[0].id, "semantic", "Gemini semantic topics create a bounded affinity across different wording");
assert.ok(explainSocialFeedItem(aiSemantic[0], { now, followedTopics: ["agricultural ai"] }).some(reason => reason.includes("Gemini found related subjects")), "AI-assisted relevance is explained transparently");
assert.ok(explainSocialFeedItem(aiSemantic[0], { now, engagedTopics: ["agricultural ai"] }).some(reason => reason.includes("subjects you have spent time reading")), "AI matches to reading interests are explained transparently");



import { interleaveResurfacedFeed } from "../src/social-feed-ranking.ts";
const mixNow = Date.now();
const freshMix = Array.from({ length: 12 }, (_, index) => ({
  id: `fresh-${index}`, title: `Fresh ${index}`, published: new Date(mixNow - index * 60_000).toISOString(),
}));
const olderMix = Array.from({ length: 4 }, (_, index) => ({
  id: `older-${index}`, title: `Worthwhile older ${index}`,
  published: new Date(mixNow - (30 + index) * 3_600_000).toISOString(), likes: 5 + index,
}));
const mixedA = interleaveResurfacedFeed([...freshMix, ...olderMix], { window: 0 });
const mixedB = interleaveResurfacedFeed([...freshMix, ...olderMix], { window: 1 });
assert.deepEqual(mixedA.slice(0, 5).map(x => x.id), freshMix.slice(0, 5).map(x => x.id), "the newest five items remain untouched");
assert.ok(mixedA.some(x => x.id.startsWith("older-")), "worthwhile older posts resurface below fresh content");
assert.notEqual(mixedA.find(x => x.id.startsWith("older-"))?.id, mixedB.find(x => x.id.startsWith("older-"))?.id, "resurfacing rotates deterministically between mix windows");
assert.deepEqual(interleaveResurfacedFeed(freshMix, { window: 0 }), freshMix, "feeds without older quality content remain unchanged");
console.log("Ten-minute freshness and deterministic resurfacing regressions passed.");

const mutedPhrase = rankSocialFeed([
  { id: "muted-title", title: "A detailed report about Artificial Intelligence in Kenya", labels: ["Technology"], published: ago(1) },
  { id: "muted-ai-topic", title: "Farming tools", labels: [], aiTopics: ["Artificial Intelligence"], published: ago(2) },
  { id: "allowed-boundary", title: "A party in the city", labels: [], published: ago(3) },
], { now, mutedTopics: ["artificial intelligence", "art"] });
assert.deepEqual(mutedPhrase.map(post => post.id), ["allowed-boundary"], "muted topic phrases apply to titles and Gemini subjects without partial-word false positives");

const mutedAiSubject = rankSocialFeed([
  { id: "ai-muted", title: "A public post", labels: ["Community"], aiTopics: ["Climate adaptation"], published: ago(1) },
  { id: "not-muted", title: "Climate change", labels: ["Weather"], published: ago(2) },
], { now, mutedTopics: ["climate adaptation"] });
assert.deepEqual(mutedAiSubject.map(post => post.id), ["not-muted"], "muted topics also suppress semantic matches supplied by Gemini");
console.log("Title, semantic-topic mute and phrase-boundary regressions passed.");

const explainReading = explainSocialFeedItem({ id: "read-creator", title: "A recent post", labels: [], authorKey: "https://example.net/read", mediaType: "video", published: ago(1) }, { now, readAuthors: ["https://example.net/read"], watchedAuthors: ["https://example.net/read"], preferredMedia: ["video"] });
assert.ok(explainReading.some(reason => reason.includes("spent time reading this creator")), "explanations disclose sustained-reading affinity");
assert.ok(explainReading.some(reason => reason.includes("watched videos from this creator")), "explanations disclose watch-history affinity");
assert.ok(explainReading.some(reason => reason.includes("media formats you prefer")), "explanations disclose media preference affinity");

const excludedFromResurface = interleaveResurfacedFeed([...freshMix, ...olderMix], { window: 0, excludeIds: ["older-0"] });
assert.ok(!excludedFromResurface.slice(0, 8).some(item => item.id === "older-0"), "recently seen posts are not deliberately resurfaced into the fresh lead");
console.log("Feed explanation and recent-resurface cooldown regressions passed.");

const freshInventory = Array.from({ length: 8 }, (_, index) => ({ id: "fresh-" + index, title: "New discovery " + index, labels: ["Topic " + index], authorKey: "creator-" + index, published: ago(1) }));
const repeatCooldown = rankSocialFeed([{ id: "seen-followed", title: "Previously viewed favourite", labels: ["Technology"], authorKey: "favourite-creator", published: ago(1) }, ...freshInventory], { now, recentlySeenIds: ["seen-followed"], followedAuthors: ["favourite-creator"], followedTopics: ["Technology"] });
assert.ok(repeatCooldown.slice(0, 8).every(item => item.id !== "seen-followed"), "when at least eight unseen candidates exist, the lead stays fresh even against a strong favourite affinity");
assert.equal(repeatCooldown[8].id, "seen-followed", "recently seen content remains available after fresh inventory is exhausted");
console.log("Fresh-inventory cooldown ranking regression passed.");

const sourceMix = rankSocialFeed([
  ...Array.from({ length: 12 }, (_, index) => ({ id: "blogger-" + index, title: "Blogger post " + index, labels: ["Blog topic " + index], sourceKey: "blogger", authorKey: "blogger-author-" + index, published: ago(1) })),
  ...Array.from({ length: 12 }, (_, index) => ({ id: "federation-" + index, title: "Federated post " + index, labels: ["Fediverse topic " + index], sourceKey: "federation", authorKey: "federated-author-" + index, published: ago(1) })),
], { now, maxPerAuthor: 2, maxPerTopic: 4, maxPerSource: 6 });
const sourceLead = sourceMix.slice(0, 10);
assert.ok(sourceLead.filter(item => item.sourceKey === "blogger").length <= 6, "Blogger does not dominate a mixed-source lead");
assert.ok(sourceLead.filter(item => item.sourceKey === "federation").length >= 4, "Fediverse creators receive meaningful exposure when inventory is available");
console.log("Mixed-source feed diversity regression passed.");

const canonicalCandidates = [
  { id: "canonical-original", title: "Kenyan creators are building a stronger digital economy with local technology", labels: ["Technology", "Kenya"], sourceKey: "blogger", canonicalUrl: "https://www.testagram.site/posts/kenya-digital?utm_source=feed", authorKey: "creator-a", published: ago(2) },
  { id: "same-url-copy", title: "A completely different cached title", labels: ["Technology"], sourceKey: "federation", canonicalUrl: "https://www.testagram.site/posts/kenya-digital", authorKey: "creator-b", published: ago(1) },
];
const canonicalDeduped = rankSocialFeed(canonicalCandidates, { now });
assert.equal(canonicalDeduped.length, 1, "tracking parameters do not bypass canonical URL deduplication");
const nearDuplicateCandidates = [
  { id: "creator-original", title: "Kenyan creators are building a stronger digital economy with local technology", labels: ["Technology", "Kenya"], sourceKey: "blogger", authorKey: "creator-a", published: ago(2) },
  { id: "creator-rewrite", title: "Kenyan creators are building a stronger digital economy with local technology today", labels: ["Technology", "Kenya"], sourceKey: "blogger", authorKey: "creator-a", published: ago(1) },
  { id: "independent-report", title: "Kenyan farmers are using mobile tools to improve crop yields across counties", labels: ["Agriculture", "Kenya"], sourceKey: "blogger", authorKey: "creator-c", published: ago(1) },
  { id: "short-greeting-a", title: "Good morning", labels: [], authorKey: "creator-d", published: ago(1) },
  { id: "short-greeting-b", title: "Good morning", labels: [], authorKey: "creator-e", published: ago(1) },
];
const deduplicated = rankSocialFeed(nearDuplicateCandidates, { now });
assert.equal(deduplicated.filter(item => item.id === "creator-original" || item.id === "creator-rewrite").length, 1, "near-identical posts from one creator are collapsed");
assert.ok(deduplicated.some(item => item.id === "independent-report"), "independent reporting on a related local topic remains discoverable");
assert.equal(deduplicated.filter(item => item.title === "Good morning").length, 2, "short generic titles are not incorrectly deduplicated");
const deduplicationOptOut = rankSocialFeed(nearDuplicateCandidates, { now, deduplicateNearDuplicates: false });
assert.equal(deduplicationOptOut.length, nearDuplicateCandidates.length, "near-duplicate suppression can be disabled for explicit custom-feed use");
const crossSourceCopies = [
  { id: "blogger-source", title: "Community volunteers organize a nationwide digital skills programme for young creators", labels: ["Community", "Technology"], sourceKey: "blogger", authorKey: "creator-x", published: ago(1) },
  { id: "federated-source", title: "Community volunteers organize a nationwide digital skills programme for young creators", labels: ["Community", "Technology"], sourceKey: "federation", authorKey: "creator-y", published: ago(1) },
];
assert.equal(rankSocialFeed(crossSourceCopies, { now }).length, 1, "strong cross-source copies with shared topic evidence collapse across Blogger and Federation");
assert.equal(rankSocialFeed(crossSourceCopies, { now, deduplicateNearDuplicates: false }).length, 2, "custom feeds can retain cross-source near-duplicates when requested");
console.log("Canonical URL, near-duplicate, independent-report and short-title safeguards passed.");

const pulseNow = Date.parse("2026-12-09T12:00:00.000Z");
const pulseAt = hours => new Date(pulseNow - hours * 3_600_000).toISOString();
const pulse = rankCommunityPulse([
  { id: "active", title: "A fresh community discussion", published: pulseAt(2), recentReplies: 8, uniqueParticipants: 6 },
  { id: "popular-only", title: "A post with one voice", published: pulseAt(1), recentReplies: 0, uniqueParticipants: 1 },
  { id: "stale", title: "A stale thread", published: pulseAt(100), recentReplies: 100, uniqueParticipants: 40 },
  { id: "small", title: "A smaller discussion", published: pulseAt(5), recentReplies: 2, uniqueParticipants: 3 },
], pulseNow, 4);
assert.deepEqual(pulse.map(item => item.id), ["active", "small"], "community pulse favors fresh multi-voice discussions over stale or popularity-only posts");
console.log("Live community pulse regressions passed.");
const creatorPriority = rankSocialFeed([
  { id: "fresh-other", title: "A fresh post", labels: [], published: ago(1), authorKey: "other-creator" },
  { id: "chosen-creator", title: "A post from a creator I selected", labels: [], published: ago(36), authorKey: "chosen-creator" },
], { now, prioritizedAuthors: ["chosen-creator"] });
assert.equal(creatorPriority[0].id, "chosen-creator", "explicit creator prioritization influences For You");
assert.ok(explainSocialFeedItem(creatorPriority[0], { now, prioritizedAuthors: ["chosen-creator"] }).some(reason => reason.includes("chose to prioritize")), "creator prioritization is explained");
const savedAffinity = rankSocialFeed([
  { id: "fresh-unrelated", title: "A fresh unrelated item", labels: ["Music"], published: ago(1), authorKey: "fresh-author" },
  { id: "saved-creator-topic", title: "A post by a creator whose work I saved", labels: ["Technology"], published: ago(12), authorKey: "saved-creator" },
], { now, savedAuthors: ["saved-creator"], savedTopics: ["Technology"] });
assert.equal(savedAffinity[0].id, "saved-creator-topic", "saved creators and topics contribute bounded feedback to recommendations");
assert.ok(explainSocialFeedItem(savedAffinity[0], { now, savedAuthors: ["saved-creator"], savedTopics: ["Technology"] }).some(reason => reason.includes("posts from this creator")), "saved creator affinity is explained");
const localAffinity = rankSocialFeed([
  { id: "global-fresh", title: "A fresh global update", labels: ["Music"], published: ago(1) },
  { id: "local-topic", title: "A community update", labels: ["Nairobi"], published: ago(10) },
], { now, localTopics: ["Nairobi", "Kenya"] });
assert.equal(localAffinity[0].id, "local-topic", "explicit profile location tags gently surface local conversations without filtering global posts");
assert.ok(localAffinity.some(item => item.id === "global-fresh"), "global discovery remains available alongside local content");



const activityAware = rankSocialFeed([
  { id: "fresh-relevant", title: "A fresh post", labels: ["Technology"], published: ago(1), authorKey: "fresh-author" },
  { id: "older-buzz", title: "A very active older conversation", labels: ["Culture"], published: ago(160), authorKey: "busy-author", recentReplies: 10000, uniqueParticipants: 10000, replies: 10000 },
], { now });
assert.equal(activityAware[0].id, "fresh-relevant", "community activity remains capped and cannot turn old popularity into feed dominance");
const activityExplain = explainSocialFeedItem({ id: "active", title: "An active discussion", labels: [], recentReplies: 4, uniqueParticipants: 3 }, { now });
assert.ok(activityExplain.some(reason => reason.includes("distinct public participants")), "the reason card discloses community participation signals");



const crossProviderInventory = Array.from({ length: 18 }, (_, index) => ({
  id: "provider-post-" + index,
  title: "Independent social conversation " + index,
  labels: [],
  published: ago(index),
  sourceKey: index % 2 ? "federation" : "blogger",
  authorKey: "creator-" + index,
}));
const crossProviderRanked = rankSocialFeed(crossProviderInventory, { now, maxPerAuthor: 2 });
assert.equal(crossProviderRanked.length, 18,
  "the unified social feed must not impose an arbitrary per-provider quota");
const explicitProviderLimited = rankSocialFeed(crossProviderInventory, { now, maxPerAuthor: 2, maxPerSource: 3 });
assert.equal(explicitProviderLimited.slice(0, 6).filter(post => post.sourceKey === "blogger").length, 3,
  "an explicit provider quota can shape the lead positions of a specialized feed");
assert.equal(explicitProviderLimited.slice(0, 6).filter(post => post.sourceKey === "federation").length, 3,
  "an explicit provider quota is symmetric across providers");
assert.equal(explicitProviderLimited.length, 18, "source quotas defer lower-ranked items rather than deleting them");


// Discovery opportunity is based on exposure scarcity, not creator popularity
// or provider. It gives genuinely under-seen creators a modest route into For You.
const discoveryPool = [
  { id: "familiar", title: "Familiar creator post", labels: ["Community"], authorKey: "creator-familiar", published: ago(1) },
  { id: "new-creator", title: "New creator post", labels: ["Community"], authorKey: "creator-new", published: ago(1) },
  { id: "new-creator-two", title: "Another new creator post", labels: ["Community"], authorKey: "creator-new-two", published: ago(1) },
];
const discoveryRanked = rankSocialFeed(discoveryPool, {
  now,
  recentAuthorCounts: { "creator-familiar": 8 },
});
assert.equal(discoveryRanked[0].id, "new-creator", "under-exposed creators receive a bounded discovery opportunity");
assert.ok(discoveryRanked.findIndex(item => item.id === "familiar") > 0, "exposure history reduces repeated creator advantage without excluding the creator");
assert.equal(discoveryRanked.length, discoveryPool.length, "creator discovery never deletes eligible posts");

// Distinct participants carry more weight than raw reply volume. A noisy
// one-author reply burst must not outrank a conversation with many voices.
const conversationRanked = rankSocialFeed([
  { id: "reply-spike", title: "A noisy reply spike", labels: ["Community"], authorKey: "spike", published: ago(1), replies: 1000, recentReplies: 500, uniqueParticipants: 1 },
  { id: "many-voices", title: "A discussion with many distinct voices", labels: ["Community"], authorKey: "many", published: ago(1), replies: 18, recentReplies: 8, uniqueParticipants: 14 },
], { now });
assert.equal(conversationRanked[0].id, "many-voices", "conversation quality values distinct participation over raw reply volume");


const scaleCandidates = Array.from({ length: 10000 }, (_, index) => ({
  id: "scale-post-" + index,
  title: "Independent creator insight " + index + " about subject " + index,
  labels: ["scale-topic-" + index],
  authorKey: "scale-author-" + index,
  sourceKey: index % 2 ? "blogger" : "federation",
  published: ago(index % 48),
}));
const scaleStart = performance.now();
const scaleRanked = rankSocialFeed(scaleCandidates, { now, maxPerAuthor: 2, maxPerTopic: 4 });
const scaleDurationMs = performance.now() - scaleStart;
assert.equal(scaleRanked.length, scaleCandidates.length, "large bounded candidate batches retain all independent eligible items");
assert.ok(scaleDurationMs < 5000, "indexed duplicate candidate selection should stay within the five-second CI budget for 10,000 independent candidates");
console.log("Indexed feed de-duplication scale regression passed:", JSON.stringify({ candidates: scaleCandidates.length, durationMs: Math.round(scaleDurationMs) }));
