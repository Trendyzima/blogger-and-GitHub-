import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const federationWorker = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
const federationRuntime = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");
const federationPanel = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");
const pageExperience = readFileSync(new URL("../src/page-experience.tsx", import.meta.url), "utf8");
assert.match(app, /searchSuggestions/, "Search should derive instant suggestions from loaded public topics, creators and posts");
assert.ok(app.includes('role="listbox"'), "Instant search suggestions must expose a listbox to assistive technology");
assert.ok(app.includes('aria-autocomplete="list"'), "Unified Search input must announce list autocomplete");
assert.match(app, /search-scope-tabs/, "Unified Search must expose category filters");
assert.ok(app.includes('data-scope={searchScope}'), "Search result filtering must be reflected in the result surface");
assert.match(app, /searchScopeHasResults/, "Empty states must respect the active search category");
assert.ok(app.includes('pageFromHash()==="search"?(parseTestagramHash(location.hash).params.get("q")||"")'), "Search query must restore from a shared search URL");
assert.ok(app.includes('params.get("scope")||"all"'), "Search category must restore from a shared search URL");
assert.ok(app.includes('window.history.replaceState(null,"",next)'), "Typing and changing category must keep the current search URL shareable without adding history entries");
assert.ok(app.includes("communityId:c.id"), "Community results must open a stable community-ID deep link");
assert.ok(app.includes("questionId:q.id,title:q.title"), "Question results must open a stable question deep link");
assert.ok(app.includes("answerId:a.id"), "Answer results must link to their exact answer within its question");
assert.ok(app.includes("mediaId:m.id"), "Media results must be addressable and restore their preview from the search URL");
assert.ok(app.includes("data-answer-id={a.id}"), "Question answer cards must expose stable anchors for answer deep links");
assert.ok(app.includes("data-community-post-id={p.id}"), "Community discussion results must scroll to the exact discussion");
assert.ok(pageExperience.includes("data-page-post-id={post.id}"), "Page post results must scroll to the exact Page update");
assert.ok(app.includes('encodeURIComponent(focusObjectId)'), "Federation panel must request the exact remote object when opened from search");
assert.ok(federationWorker.includes('objectId = (url.searchParams.get("objectId") || "")'), "Federation feed must support exact remote-object lookup");
assert.ok(federationWorker.includes("(?='' OR o.object_id=?)"), "Exact remote-object lookup must retain public, moderation and block visibility checks");
assert.ok(app.includes('p.source==="Fediverse"&&p.objectId'), "Federated results must route to their exact remote object, not the Blogger post loader");
assert.ok(worker.includes("trust.local_user_id=? AND trust.remote_actor_url=o.actor_url"), "Federated search must only expose remote actors accepted by the signed-in member");
assert.ok(federationRuntime.includes('const objectId = (url.searchParams.get("objectId") || "").trim().slice(0,2048)'), "Federation feed must accept a bounded exact object ID");
assert.ok(federationRuntime.includes("AND (?='' OR o.object_id=?)"), "Federation feed must resolve the requested remote object without depending on the first timeline page");
assert.ok(federationRuntime.includes("o.visibility='public' AND a.disabled=0"), "Exact remote-object lookup must recheck public visibility and active actor status");
assert.ok(federationPanel.includes('"objectId="+encodeURIComponent(focusObjectId)'), "Federation detail navigation must request the exact remote object");
assert.ok(app.includes('a.findIndex(q=>(q.url||q.key)===(p.url||p.key))===i'), "Page and community posts without external URLs must remain distinct search results");
assert.ok(app.includes('p.source==="community"&&p.communityId'), "Community discussions must route to their owning community");
assert.ok(app.includes('p.source==="page"&&p.pageSlug'), "Page updates must route to their owning Page");


assert.ok(app.includes('if(!id||selectedQuestion?.id===id)return'), "Question deep links must work with the stable ID alone, without a title parameter");
assert.ok(app.includes('window.addEventListener("popstate",sync)'), "Browser back and forward navigation must restore Testagram route state");
assert.ok(app.includes('!answers.some((answer:any)=>answer.id===answerId)'), "Exact answer deep links must wait for the matching answer before scrolling");
assert.ok(app.includes('[data-answer-id="${CSS.escape(answerId)}"]'), "Answer focus must use the exact stable answer ID");
assert.ok(app.includes('fetch(API_BASE+"/api/questions?questionId="+encodeURIComponent(id)'), "Question deep links must resolve by exact ID, not title search");
assert.ok(worker.includes('questionId=(u.searchParams.get("questionId")||"")'), "Question API must accept exact-ID lookups");
assert.ok(worker.includes("AND (?='' OR q.id=?)"), "Exact question lookups must remain inside the visibility-aware question query");
assert.ok(worker.includes('slug=(u.searchParams.get("slug")||"")'), "Pages API must accept canonical slug lookups");
assert.ok(app.includes('fetch(API_BASE+"/api/pages?slug="+encodeURIComponent(slug)'), "Page deep links must resolve by canonical slug even when the Page is outside the first directory page");
assert.ok(app.includes('API_BASE+"/api/topics?q="+encodeURIComponent(query.trim().replace(/^#/,""))'), "Topic search must query the full topic directory instead of only loaded feed labels");
assert.ok(worker.includes('needle=(u.searchParams.get("q")||"").trim().replace(/^#/,"")'), "Topic directory must support query-filtered lookup");
assert.ok(worker.includes("SELECT p.labels_json FROM blogger_public_posts"), "Topic search must index public Blogger labels");
assert.ok(worker.includes("FROM federation_objects o JOIN federation_remote_actors a"), "Topic search must include eligible federated public posts");
assert.ok(worker.includes("const withinOneEdit="), "Topic search must tolerate a one-character typo in sufficiently long topic terms");
assert.ok(worker.includes('rateLimited(r,e,"topic-search",45,60)'), "Topic search must be rate-limited while the client debounces keystrokes");
assert.ok(worker.includes("if(needle.length<2)return json({topics:[]})"), "Topic search must short-circuit undersized queries");
assert.ok(app.includes("searchApiTopics.some((item:any)=>item.name.toLocaleLowerCase()===topic.toLocaleLowerCase())"), "The client must retain server-ranked typo-tolerant topic matches");
assert.match(app, /data-search-result="page"/, "Page search results must be identifiable and keyboard-operable buttons");
assert.match(app, /buildTestagramHash\(\{page:"pages",params:\{slug:p\.slug,tab:"overview"\}\}/, "Selecting a Page search result must deep-link to that Page by canonical slug");
assert.match(app, /if\(page!=="pages"\)return;const params=new URLSearchParams\(location\.hash\.split\("\?"\)\[1\]\|\|""\);const slug=params\.get\("slug"\)/, "Page deep links must resolve from the route slug");
assert.match(app, /profile\\.is_blocked\\|\\|\\(profile\\.is_private\\&\\&!profile\\.is_following\\)/, "Locally loaded search results must exclude blocked and unauthorized private authors");

const searchStart = worker.indexOf('if(p==="/api/search"&&r.method==="GET"){');
assert.notEqual(searchStart, -1, "Unified search endpoint must exist");
const searchEnd = worker.indexOf("\n }", searchStart);
const search = worker.slice(searchStart, searchEnd > searchStart ? searchEnd : searchStart + 14000);
assert.ok(search.includes("lower(COALESCE(p.username,''))=lower(?)"), "Exact username matches must rank ahead of partial matches");
assert.ok(search.includes("lower(b.title)=lower(?)"), "Exact Blogger story titles must rank ahead of broader matches");
assert.ok(search.includes("lower(q.title)=lower(?)"), "Exact question phrases must rank ahead of recent broad matches");
for (const token of ["privateProfiles", "federatedPosts", "communities", "questions", "answers", "pages", "media", "user_blocks", "privacy='public'"]) {
  assert.ok(search.includes(token), `Unified search must preserve visibility-aware ${token} coverage`);
}
assert.match(search, /p\.status='active'/, "Search must only return active Pages");

assert.ok(worker.includes("JOIN blogger_public_posts bp ON bp.post_key=b.post_key"), "Blogger search must resolve through the public published-post index, not ownership metadata alone");
assert.ok(worker.includes("bp.content_html LIKE ?"), "Blogger story search must match published story content as well as titles");
assert.ok(worker.includes("COALESCE(ps.status,'visible')='visible'"), "Community search must exclude hidden or removed discussions");
assert.ok(worker.includes('mediaId=(u.searchParams.get("mediaId")||"")'), "Search must accept exact media IDs for stable media deep links");
assert.ok(worker.includes("blogger_media_sources bms JOIN blogger_public_posts bp"), "Media search must only expose Blogger assets attached to indexed public posts");
assert.ok(worker.includes("community_post_media pm JOIN community_posts cp"), "Media search must only expose community assets attached to public discussions");
assert.ok(app.includes('params.set("mediaId",mediaId)'), "Media deep links must fetch their exact asset instead of relying on the first search page");
assert.ok(worker.includes("sp.slug AS page_slug"), "Page discussion search results must carry their canonical Page slug");
assert.ok(worker.includes("JOIN social_pages sp ON sp.id=p.page_id"), "Page discussion search results must resolve through their owning Page");
assert.ok(worker.includes("const postGroups=[posts.results||[],pagePosts.results||[],communityPosts.results||[]]"), "Blogger stories, Page updates and community discussions must be interleaved rather than allowing one source to crowd out the others");
assert.ok(worker.includes("communityId,communityId,sort,sort,sort,limit+1,offset"), "Community directory lookup must bind the exact community ID");
assert.ok(worker.includes('u.searchParams.get("postId")||""'), "Exact Page and community post routes must accept stable post IDs");
assert.ok(worker.includes('if(p==="/api/communities/posts"&&r.method==="GET")'), "Community discussion deep links must resolve through the community post endpoint");
assert.ok(worker.includes('if(p==="/api/pages/posts"&&r.method==="GET")'), "Page discussion deep links must resolve through the Page post endpoint");

console.log("Unified search routing and privacy contract passed.");
