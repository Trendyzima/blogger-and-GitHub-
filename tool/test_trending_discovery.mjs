import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/trending-discovery.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/trending-discovery.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

for (const token of [
  'data-testid="trending-discovery"',
  '24 hours',
  '7 days',
  '✦ For you',
  '# Hashtags',
  'Creators shaping conversations',
  'Rising',
  'Emerging',
  'Follow',
  '/api/topics/follow',
  'Blogger',
  'Fediverse',
  'discovery-session estimates',
  'Private profiles, blocked accounts and moderator-hidden posts',
]) assert.ok(component.includes(token), `Trending discovery missing capability: ${token}`);

assert.ok(app.includes('const TrendingDiscovery=React.lazy(()=>import("./trending-discovery")'), "Trending is loaded as a route-level chunk");
assert.ok(app.includes("<TrendingDiscovery apiBase={API_BASE}"));
assert.ok(app.includes("followedTopics={topics.filter(topic=>topic.following).map(topic=>topic.name)}"), "Trending must receive the canonical app-owned followed topics");
assert.ok(component.includes("followedTopics: string[]") && component.includes("const followed = followedTopics;"), "Trending must render the shared topic state rather than fetching its own copy");
assert.ok(!component.includes("useState<string[]>") && !component.includes('fetch(apiBase + "/api/topics/follow", { credentials: "include", cache: "no-store" })'), "Trending must not create a competing followed-topic state owner");
assert.ok(styles.includes("@media(max-width:640px)"), "Trending discovery must be mobile responsive");
assert.ok(component.includes("onTopicFollowChange(topic.name, !isFollowing)"), "Trending topic follows must update the shared discovery state");
assert.ok(app.includes("onTopicFollowChange={"), "Trending route must wire topic follows into the shared app state");
assert.ok(styles.includes("min-height:46px"), "Trend controls need comfortable touch targets");

console.log("Trending discovery contract passed: time windows, trend filters, people discovery, persistent follows, public-source attribution and mobile controls.");

// Ranking/discovery typography stays readable on narrow and wide screens.
const rankingCss = readFileSync(new URL("../src/trending-discovery.css", import.meta.url), "utf8");
assert.match(rankingCss, /\.trending-discovery\s*\{font-size:14px\}/);
assert.match(rankingCss, /\.trending-topic-main>b\s*\{font-size:17px\}/);
assert.match(rankingCss, /\.trending-topic-main>span\s*\{font-size:12px\}/);