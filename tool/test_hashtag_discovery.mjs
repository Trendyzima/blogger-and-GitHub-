import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/hashtag-discovery.tsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/hashtag-discovery.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const safety = readFileSync(new URL("../src/content-safety.ts", import.meta.url), "utf8");
const blogger = readFileSync(new URL("../src/blogger.ts", import.meta.url), "utf8");

for (const token of [
  'data-testid="hashtag-discovery-studio"',
  '"trending" | "latest" | "media" | "following"',
  '"/api/topics/follow"',
  '＋ Follow',
  'Related topics',
  'Conversations in #',
  'extractTags',
  'TOPIC OVERVIEW',
  'loaded posts',
  'onMuteTopic',
  'onUnmuteTopic',
]) assert.ok(component.includes(token), `Hashtag discovery missing capability: ${token}`);

assert.ok(app.includes('import("./hashtag-discovery")'));
assert.ok(app.includes("<HashtagDiscovery apiBase={API_BASE}"));
assert.ok(app.includes("followedTopics={topics.filter(topic=>topic.following).map(topic=>topic.name)}"), "Hashtags must receive the canonical app-owned followed topics");
assert.ok(component.includes("followedTopics: string[]") && component.includes("const followed = followedTopics;"), "Hashtags must render the shared topic state rather than fetching its own copy");
assert.ok(!component.includes("useState<string[]>") && !component.includes('fetch(apiBase + "/api/topics/follow", { credentials: "include", cache: "no-store" })'), "Hashtags must not create a competing followed-topic state owner");
const hashtagRouteStart = app.indexOf("<HashtagDiscovery");
const hashtagRouteEnd = app.indexOf("/>", hashtagRouteStart);
const hashtagRoute = app.slice(hashtagRouteStart, hashtagRouteEnd);
assert.ok(hashtagRoute.includes("onSignIn={()=>setAccountOpen(true)}"), "Hashtag follow prompts must open the existing sign-in flow");
assert.ok(hashtagRoute.includes("onTopicFollowChange="), "Successful topic follows must synchronize the app topic state");
assert.ok(component.includes("if (!signedIn) { onSignIn(); return; }"), "Guests must authenticate before following a topic");
assert.ok(component.includes("onTopicFollowChange(item.name, !isFollowing)"), "Successful follow mutations must notify the app");
assert.ok(app.includes('page!=="hashtags"'), "Generic feed must not duplicate hashtag-scoped results");
assert.ok(worker.includes('if(p==="/api/topics/follow"'));
assert.ok(worker.includes("topic_key,topic_name FROM followed_topics"), "Followed hashtags must be returned even when no question uses the topic");
assert.ok(worker.includes('replace(/[^\\p{L}\\p{N}]+/gu'), "Followed hashtag keys must support Unicode scripts");
assert.ok(styles.includes("@media(max-width:640px)"), "Hashtag discovery must be mobile responsive");
assert.ok(component.includes('"/api/search?" + new URLSearchParams({ q: topic })'), "A clicked hashtag must retrieve matching content from the unified public search API");
assert.ok(component.includes('credentials: "include"') && component.includes("new AbortController()"), "Hashtag discovery must preserve the signed-in Fediverse trust context and cancel stale requests");
assert.ok(component.includes("12000"), "Hashtag search must have a bounded request timeout");
assert.ok(component.includes('setRemoteLoading(false); }, 12000)'), "A hashtag request timeout must explicitly release its loading state");
assert.ok(component.includes("remotePosts.filter(post => post.source === \"blogger\")"), "Hashtag search must not misroute Page or community results as Blogger posts");
assert.ok(component.includes("post.labels.some(tag => keyOf(tag) === active.key)"), "Blogger hashtag results must match canonical labels");
assert.ok(component.includes("extractTags(post.title || \"\")"), "Fediverse hashtag results must match the actual hashtag token");
assert.ok(component.includes("remoteLoading") && component.includes("remoteError"), "Hashtag loading must end with a recoverable state on success, timeout or failure");
assert.ok(worker.includes("bp.content_html,bp.labels_json"), "Unified search must return only public Blogger content and labels needed to resolve exact hashtags");
assert.ok(app.includes('window.location.hash="#/hashtags?tag="+encodeURIComponent(clean)'), "Hashtag deep links must preserve the selected topic in the URL");


assert.ok(component.includes("!isGeneralAudienceTopicAllowed(display)"), "Hashtag directory must reject unsafe labels from every source");
assert.ok(component.includes("trends.filter(item => isGeneralAudienceTopicAllowed(item.tag))"), "Remote trend labels must pass the audience gate");
assert.ok(app.includes(".filter(isGeneralAudienceTopicAllowed)"), "Home and search topic suggestions must filter unsafe labels");
assert.ok(blogger.includes("isGeneralAudienceTopicAllowed(label)"), "Blogger posts with unsafe labels must not enter public discovery");
assert.ok(blogger.includes("appcreator24\\\\.com|caster\\\\.fm"), "Known promotional hosts must not become post link previews");
assert.ok(safety.includes("horny|blowjobs?|handjobs?"), "Client safety must mirror the Worker explicit-topic policy");
assert.ok(worker.includes("generalAudienceTopicAllowed(value)"), "Public post serialization must filter unsafe labels server-side");

console.log("Hashtag discovery contract passed: text/category tag extraction, trend/latest/media/following views, topic detail, related tags, persistent follows, mute controls and responsive layout.");
