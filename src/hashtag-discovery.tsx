import React from "react";
import type { SocialPost } from "./blogger";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { isGeneralAudienceTopicAllowed } from "./content-safety";
import "./hashtag-discovery.css";

type Trend = { tag: string; count: number; rising?: boolean; emerging?: boolean; velocityPerHour?: number };
type Props = {
  apiBase: string;
  signedIn: boolean;
  onSignIn: () => void;
  initialTopic: string;
  posts: SocialPost[];
  federatedPosts: FederatedDiscoveryPost[];
  trends: Trend[];
  followedTopics: string[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpenCreator: (profileUrl: string) => void;
  mutedKeywords: string[];
  onOpenPost: (post: SocialPost) => void;
  onSelectTopic: (topic: string) => void;
  onTopicFollowChange: (topic: string, following: boolean) => void;
  onMuteTopic: (topic: string) => Promise<void>;
  onUnmuteTopic: (topic: string) => Promise<void>;
  onRefresh: () => void;
  refreshing: boolean;
};

type TopicItem = { name: string; key: string; count: number; latest: string; creators: number; media: number; rising: boolean; emerging: boolean; velocity: number; recent: number; previous: number; related: string[] };

const clean = (value: string) => value.normalize("NFKC").replace(/^#+/, "").trim();
const keyOf = (value: string) => clean(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const extractTags = (value: string) => Array.from(value.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}\p{M}_]{1,48})/gu), match => match[1]);
const time = (value: string) => { const parsed = Date.parse(value); return Number.isFinite(parsed) ? parsed : 0; };
const relative = (value: string) => { const age = Math.max(0, Date.now() - time(value)); if (!time(value)) return "Date unavailable"; const minutes = Math.floor(age / 60000); return minutes < 60 ? minutes + "m ago" : minutes < 1440 ? Math.floor(minutes / 60) + "h ago" : Math.floor(minutes / 86400) + "d ago"; };

export function HashtagDiscovery({ apiBase, signedIn, onSignIn, initialTopic, posts, federatedPosts, trends, followedTopics, hasMore, loadingMore, onLoadMore, onOpenCreator, mutedKeywords, onOpenPost, onSelectTopic, onTopicFollowChange, onMuteTopic, onUnmuteTopic, onRefresh, refreshing }: Props) {
  const [query, setQuery] = React.useState("");
  const [tab, setTab] = React.useState<"trending" | "latest" | "media" | "following">("trending");
  const followed = followedTopics;
  const [busyKey, setBusyKey] = React.useState("");
  const [error, setError] = React.useState("");
  const [remotePosts, setRemotePosts] = React.useState<any[]>([]);
  const [remoteFederatedPosts, setRemoteFederatedPosts] = React.useState<any[]>([]);
  const [remoteLoading, setRemoteLoading] = React.useState(false);
  const [remoteError, setRemoteError] = React.useState("");
  const [showAll, setShowAll] = React.useState(false);
  const searchBloggerPosts = React.useMemo(() => remotePosts.filter(post => post.source === "blogger").map(post => { let labels: string[] = []; try { const parsed = JSON.parse(String(post.labels_json || "[]")); if (Array.isArray(parsed)) labels = parsed.map(value => String(value)); } catch {} return { id: String(post.id || post.url || ""), title: String(post.title || ""), html: String(post.content_html || post.title || ""), author: String(post.display_name || "Testagram creator"), authorUrl: "", published: String(post.created_at || ""), url: String(post.url || ""), labels, image: undefined, images: [], video: undefined, commentsUrl: "" }; }), [remotePosts]);
  const searchRemotePosts = React.useMemo(() => remoteFederatedPosts.map(post => ({ ...post, url: String(post.url || ""), title: String(post.title || ""), author: String(post.author || "Fediverse creator"), actorUrl: String(post.actor_url || ""), handle: String(post.preferred_username || ""), published: String(post.created_at || ""), labels: [] as string[], attachments: [] as any[] })), [remoteFederatedPosts]);
  const allPosts = React.useMemo(() => Array.from(new Map([...posts, ...searchBloggerPosts].map(post => [post.url || post.id, post])).values()), [posts, searchBloggerPosts]);
  const allFederatedPosts = React.useMemo(() => Array.from(new Map([...federatedPosts, ...searchRemotePosts].map(post => [post.url, post])).values()), [federatedPosts, searchRemotePosts]);
  React.useEffect(() => {
    const topic = clean(initialTopic);
    if (!topic || !apiBase) { setRemotePosts([]); setRemoteFederatedPosts([]); setRemoteError(""); setRemoteLoading(false); return; }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { controller.abort(); setRemoteError("Hashtag search timed out. Please retry."); setRemoteLoading(false); }, 12000);
    setRemoteLoading(true); setRemoteError("");
    fetch(apiBase.replace(/\/+$/, "") + "/api/search?" + new URLSearchParams({ q: topic }), { credentials: "include", cache: "no-store", signal: controller.signal, headers: { accept: "application/json" } })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Hashtag results could not be loaded"); return data; })
      .then(data => { if (controller.signal.aborted) return; setRemotePosts(Array.isArray(data.posts) ? data.posts : []); setRemoteFederatedPosts(Array.isArray(data.federatedPosts) ? data.federatedPosts : []); })
      .catch(reason => { if (!controller.signal.aborted) setRemoteError(reason instanceof Error ? reason.message : "Hashtag results could not be loaded"); })
      .finally(() => { window.clearTimeout(timeout); if (!controller.signal.aborted) setRemoteLoading(false); });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [apiBase, initialTopic]);
  const topicItems = React.useMemo(() => {
    const byKey = new Map<string, { name: string; count: number; latest: string; creators: Set<string>; media: number; related: Map<string, number>; recent: number; previous: number }>();
    const add = (name: string, author: string, published: string, hasMedia: boolean, tags: string[]) => {
      const display = clean(name); const key = keyOf(display); if (display.length < 2 || !key || !isGeneralAudienceTopicAllowed(display)) return;
      let item = byKey.get(key);
      if (!item) { item = { name: display, count: 0, latest: "", creators: new Set(), media: 0, related: new Map(), recent: 0, previous: 0 }; byKey.set(key, item); }
      item.count += 1; if (time(published) > time(item.latest)) item.latest = published; const age = Date.now() - time(published); if (age >= 0 && age <= 86400000) item.recent += 1; else if (age > 86400000 && age <= 604800000) item.previous += 1;
      if (author) item.creators.add(author); if (hasMedia) item.media += 1;
      for (const related of tags) { const other = keyOf(related); if (other && other !== key) item.related.set(other, (item.related.get(other) || 0) + 1); }
    };
    for (const post of allPosts) { const tags = Array.from(new Set([...(post.labels || []), ...extractTags((post.title || "") + " " + (post.html || "").replace(/<[^>]*>/g, " "))])); for (const tag of tags) add(tag, post.authorUrl || post.author, post.published, !!(post.image || post.video || post.images?.length), tags); }
    for (const post of allFederatedPosts) { const tags = Array.from(new Set([...(post.labels || []), ...extractTags(post.title || "")])); for (const tag of tags) add(tag, post.actorUrl || post.handle, post.published, false, tags); }
    for (const name of followed) { const key = keyOf(name); if (key && isGeneralAudienceTopicAllowed(name) && !byKey.has(key)) byKey.set(key, { name: clean(name), count: 0, latest: "", creators: new Set(), media: 0, related: new Map(), recent: 0, previous: 0 }); }
    const trendByKey = new Map(trends.filter(item => isGeneralAudienceTopicAllowed(item.tag)).map(item => [keyOf(item.tag), item]));
    return Array.from(byKey.entries()).map(([key, item]): TopicItem => {
      const trend = trendByKey.get(key);
      return { name: item.name, key, count: item.count, latest: item.latest, creators: item.creators.size, media: item.media, rising: !!trend?.rising || (item.recent >= 2 && item.recent > item.previous / 6), emerging: !!trend?.emerging || (item.recent >= 2 && item.previous === 0), velocity: Number(trend?.velocityPerHour ?? item.recent / 24), recent: item.recent, previous: item.previous, related: Array.from(item.related.entries()).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([relatedKey])=>byKey.get(relatedKey)?.name || "") };
    }).sort((a,b)=>b.count-a.count || time(b.latest)-time(a.latest));
  }, [allPosts, allFederatedPosts, trends, followed]);

  const followedKeys = React.useMemo(() => new Set(followed.map(keyOf)), [followed]);
  const mutedKeys = React.useMemo(() => new Set(mutedKeywords.map(keyOf)), [mutedKeywords]);
  const matching = topicItems.filter(item => item.name.toLocaleLowerCase().includes(clean(query).toLocaleLowerCase()));
  const visibleTopics = (tab === "following" ? matching.filter(item => followedKeys.has(item.key)) : tab === "media" ? matching.filter(item => item.media > 0) : matching);
  if (tab === "trending") visibleTopics.sort((a,b)=>Number(b.rising)-Number(a.rising)||Number(b.emerging)-Number(a.emerging)||b.count-a.count);
  if (tab === "latest") visibleTopics.sort((a,b)=>time(b.latest)-time(a.latest));
  const active = topicItems.find(item => item.key === keyOf(initialTopic)) || (clean(initialTopic) && isGeneralAudienceTopicAllowed(initialTopic) ? { name: clean(initialTopic), key: keyOf(initialTopic), count: remotePosts.length + remoteFederatedPosts.length, latest: "", creators: 0, media: 0, rising: false, emerging: false, velocity: 0, recent: 0, previous: 0, related: [] as string[] } : undefined);
  const currentPosts = React.useMemo(() => {
    if (!active || mutedKeys.has(active.key)) return [];
    const blogger = allPosts.filter(post => Array.from(new Set([...(post.labels || []), ...extractTags((post.title || "") + " " + (post.html || "").replace(/<[^>]*>/g, " "))])).some(tag => keyOf(tag) === active.key));
    const remote = allFederatedPosts.filter(post => Array.from(new Set([...(post.labels || []), ...extractTags(post.title || "")])).some(tag => keyOf(tag) === active.key));
    const searchedBlogger = searchBloggerPosts.filter(post => (post.labels.some(tag => keyOf(tag) === active.key) || extractTags((post.title || "") + " " + (post.html || "").replace(/<[^>]*>/g, " ")).some(tag => keyOf(tag) === active.key)) && !blogger.some(item => item.url === post.url)).map(post => ({ kind: "blogger" as const, post, published: post.published }));
    const searchedFederated = searchRemotePosts.filter(post => extractTags(post.title || "").some(tag => keyOf(tag) === active.key) && !remote.some(item => item.url === post.url)).map(post => ({ kind: "federation" as const, post, published: post.published }));
    const entries = [...blogger.map(post => ({ kind: "blogger" as const, post, published: post.published })), ...remote.map(post => ({ kind: "federation" as const, post, published: post.published })), ...searchedBlogger, ...searchedFederated];
    if (tab === "media") return entries.filter(entry => entry.kind === "blogger" && !!(entry.post.image || entry.post.video || entry.post.images?.length)).sort((a,b)=>time(b.published)-time(a.published));
    if (tab === "trending") return entries.sort((a,b)=>time(b.published)-time(a.published));
    return entries.sort((a,b)=>time(b.published)-time(a.published));
  }, [active, allPosts, allFederatedPosts, searchBloggerPosts, searchRemotePosts, tab]);

  const toggleFollow = async (item: TopicItem) => {
    if (!signedIn) { onSignIn(); return; }
    setBusyKey(item.key); setError("");
    try {
      const isFollowing = followedKeys.has(item.key);
      const response = await fetch(apiBase + "/api/topics/follow", { method: isFollowing ? "DELETE" : "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic: item.name }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not update hashtag follow");
      onTopicFollowChange(item.name, !isFollowing);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update hashtag follow"); }
    finally { setBusyKey(""); }
  };

  const activeMuted = !!active && mutedKeys.has(active.key);
  return <section className="hashtag-studio" data-testid="hashtag-discovery-studio" aria-label="Hashtag discovery">
    <header className="hashtag-studio-hero">
      <div className="hashtag-hero-copy"><span className="hashtag-eyebrow">TESTAGRAM TOPIC NETWORK</span><h2>{active ? "#" + active.name : "Find your next rabbit hole."}</h2><p>Follow the ideas, creators and conversations you want more of. Every topic opens into the people and posts behind it.</p><div className="hashtag-live-row"><span className={"hashtag-live-dot"+(refreshing?" is-refreshing":"")}></span><b>{refreshing?"Refreshing conversations":"Topics from across your community"}</b><button type="button" onClick={onRefresh} disabled={refreshing}>{refreshing?"Updating…":"↻ Refresh"}</button></div></div>
      <div className="hashtag-hero-stats"><span><b>{topicItems.length}</b><small>topics found</small></span><span><b>{followed.length}</b><small>you follow</small></span></div>
    </header>
    <label className="hashtag-studio-search"><span aria-hidden="true">⌕</span><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search hashtags and topics" aria-label="Search hashtags and topics"/>{query&&<button type="button" onClick={()=>setQuery("")} aria-label="Clear search">×</button>}</label>
    <nav className="hashtag-studio-tabs" aria-label="Hashtag views">
      {(["trending","latest","media","following"] as const).map(value=><button type="button" key={value} className={tab===value?"active":""} onClick={()=>setTab(value)}>{value==="trending"?"↗ Trending":value==="latest"?"◷ Latest":value==="media"?"▧ Media":"♡ Following"}{value==="following"&&<small>{followed.length}</small>}</button>)}
    </nav>
    {(error||remoteError)&&<p className="hashtag-studio-error" role="status">{error||remoteError}</p>}{remoteLoading&&<p className="hashtag-studio-loading" role="status" aria-live="polite">Finding more public conversations about #{clean(initialTopic)}…</p>}
    {active&&<section className="hashtag-topic-detail">
      <div className="hashtag-topic-title"><div><span className="hashtag-eyebrow">TOPIC OVERVIEW</span><h3>#{active.name}</h3><p>{active.count} matching posts in the currently loaded community window · {active.creators} creators</p></div><div className="hashtag-topic-actions"><button type="button" disabled={busyKey===active.key} onClick={()=>void toggleFollow(active)}>{busyKey===active.key?"Saving…":followedKeys.has(active.key)?"Following ✓":"＋ Follow"}</button><button type="button" onClick={()=>!signedIn?onSignIn():activeMuted?void onUnmuteTopic(active.name):void onMuteTopic(active.name)}>{activeMuted?"Unmute":"Mute"}</button></div></div>
      <div className="hashtag-topic-metrics"><span><b>{active.media}</b><small>media posts</small></span><span><b>{active.creators}</b><small>creators</small></span><span><b>{active.latest?relative(active.latest):"—"}</b><small>last activity</small></span><span><b>{active.velocity.toFixed(1)}/h</b><small>trend velocity</small></span></div>
      {active.related.length>0&&<div className="hashtag-related"><b>Related topics</b>{active.related.map(name=><button type="button" key={name} onClick={()=>onSelectTopic(name)}>#{name}</button>)}</div>}
      {currentPosts.length>0&&<div className="hashtag-creators"><b>Creators in this conversation</b><div>{Array.from(new Map(currentPosts.map(entry=>entry.kind==="blogger"?[entry.post.authorUrl,{name:entry.post.author,url:entry.post.authorUrl,remote:false}]:[entry.post.actorUrl,{name:entry.post.author,url:entry.post.actorUrl,remote:true}])).values()).slice(0,8).map(creator=>creator.remote?<a key={creator.url} href={creator.url} target="_blank" rel="noreferrer">{creator.name} ↗</a>:<button type="button" key={creator.url} onClick={()=>onOpenCreator(creator.url)}>{creator.name}</button>)}</div></div>}
      <div className="hashtag-topic-feed-head"><b>Conversations in #{active.name}</b><span>{currentPosts.length} loaded</span></div>
      <div className="hashtag-topic-feed">
        {currentPosts.slice(0,30).map(entry=>entry.kind==="blogger"?<article className="hashtag-post" key={entry.post.id}><button type="button" className="hashtag-post-main" onClick={()=>onOpenPost(entry.post)}>{entry.post.image?<img src={entry.post.image} alt="" loading="lazy"/>:entry.post.video?<span className="hashtag-video-thumb">▶ VIDEO</span>:null}<span><b>{entry.post.title||"Community post"}</b><small>{entry.post.author} · {relative(entry.post.published)}</small><p>{entry.post.labels.slice(0,5).map(tag=>"#"+tag).join(" ")}</p></span></button></article>:<article className="hashtag-post" key={entry.post.url}><div className="hashtag-remote-post">{entry.post.attachments?.find((media: { mediaType: string; url: string })=>media.mediaType.startsWith("image/")&&media.url.startsWith("https://"))&&<img src={entry.post.attachments.find((media: { mediaType: string; url: string })=>media.mediaType.startsWith("image/")&&media.url.startsWith("https://"))!.url} alt="" loading="lazy" decoding="async"/>}<div><b>{entry.post.author}</b><small>{entry.post.handle} · Fediverse · {relative(entry.post.published)}</small><p>{entry.post.title}</p><a href={entry.post.url} target="_blank" rel="noreferrer">Open original post ↗</a></div></div></article>)}
        {!currentPosts.length&&!remoteLoading&&<p className="hashtag-studio-empty">No matching public posts were found for this topic yet. Try refreshing or exploring a related hashtag.</p>}
      </div>
      {hasMore&&<button type="button" className="hashtag-show-more" disabled={loadingMore} onClick={onLoadMore}>{loadingMore?"Loading more posts…":"Load more hashtag conversations"}</button>}
      <p className="hashtag-studio-note">Counts reflect the posts currently available to this discovery session, not a platform-wide total.</p>
    </section>}
    <section className="hashtag-topic-directory"><div className="hashtag-topic-directory-head"><div><span className="hashtag-eyebrow">{tab==="trending"?"MOMENTUM & DISCOVERY":tab==="latest"?"RECENTLY ACTIVE":tab==="media"?"VISUAL CONVERSATIONS":"YOUR INTERESTS"}</span><h3>{tab==="trending"?"Topics gaining attention":tab==="latest"?"Recently active hashtags":tab==="media"?"Hashtags with visual stories":"Your followed hashtags"}</h3></div><span>{visibleTopics.length} topics</span></div>
      <div className="hashtag-topic-grid">{visibleTopics.slice(0,showAll?60:18).map((item,index)=><article className={"hashtag-topic-card"+(active?.key===item.key?" selected":"")} key={item.key}>
        <button type="button" className="hashtag-topic-open" onClick={()=>onSelectTopic(item.name)}><span className="hashtag-topic-rank">{index+1}</span><span className="hashtag-topic-copy"><b>#{item.name}</b><small>{item.count} loaded posts · {item.creators} creators · {item.media} media</small>{item.rising&&<em>↗ Rising · {item.recent} in 24h</em>}{item.emerging&&<em>✦ Emerging</em>}</span><span className="hashtag-topic-arrow">→</span></button><div className="hashtag-topic-signal"><span><i style={{width:Math.min(100,Math.max(6,item.recent+item.previous?item.recent/(item.recent+item.previous)*100:6))+"%"}}/></span><small>{item.recent?item.recent+" fresh posts today":"Waiting for new posts"}</small></div>
        <div className="hashtag-topic-card-actions"><button type="button" disabled={busyKey===item.key} onClick={()=>void toggleFollow(item)}>{!signedIn?"Sign in to follow":followedKeys.has(item.key)?"Following":"＋ Follow"}</button><button type="button" onClick={()=>!signedIn?onSignIn():mutedKeys.has(item.key)?void onUnmuteTopic(item.name):void onMuteTopic(item.name)}>{mutedKeys.has(item.key)?"Unmute":"Mute"}</button></div>
      </article>)}</div>
      {!visibleTopics.length&&<p className="hashtag-studio-empty">{tab==="following"?"You haven't followed any hashtags yet. Explore Trending and follow topics to build this list.":"No matching hashtags have arrived in the loaded posts yet. Publish posts with topic labels or try a broader search."}</p>}
      {visibleTopics.length>18&&!showAll&&<button type="button" className="hashtag-show-more" onClick={()=>setShowAll(true)}>Show more topics</button>}
    </section>
    {active&&<button type="button" className="hashtag-back-to-all" onClick={()=>onSelectTopic("")}>← Back to all hashtags</button>}
  </section>;
}
