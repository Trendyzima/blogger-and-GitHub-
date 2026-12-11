import React from "react";
import type { SocialPost } from "./blogger";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { rankTrendingVelocity } from "./trending-velocity";
import "./trending-discovery.css";

type Trend = { tag: string; count: number; rising?: boolean; emerging?: boolean; velocityPerHour?: number };
type Props = {
  apiBase: string;
  signedIn: boolean;
  onSignIn: () => void;
  posts: SocialPost[];
  federatedPosts: FederatedDiscoveryPost[];
  trends: Trend[];
  onOpenCreator: (profileUrl: string) => void;
  onOpenHashtag: (topic: string) => void;
  onTopicFollowChange: (topic: string, following: boolean) => void;
  onRefresh: () => void;
  refreshing: boolean;
};
type Entry = {
  key: string;
  title: string;
  author: string;
  authorKey: string;
  profileUrl: string;
  published: string;
  source: "Blogger" | "Fediverse";
  media: boolean;
  preview?: string;
};
type Person = { key: string; name: string; url: string; source: "Blogger" | "Fediverse"; posts: number; latest: string; media: number };
type Topic = { name: string; count: number; rising: boolean; emerging: boolean; velocity: number; authors: number; score: number; mediaPreviews: string[] };

const timestamp = (value: string) => {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : 0;
};
const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const compact = (value: number) => new Intl.NumberFormat(undefined, { notation: value >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
const relative = (value: string) => {
  const age = Math.max(0, Date.now() - timestamp(value));
  if (!timestamp(value)) return "Date unavailable";
  if (age < 3_600_000) return Math.max(1, Math.floor(age / 60_000)) + "m ago";
  if (age < 86_400_000) return Math.floor(age / 3_600_000) + "h ago";
  return Math.floor(age / 86_400_000) + "d ago";
};

export function TrendingDiscovery({ apiBase, signedIn, onSignIn, posts, federatedPosts, trends, onOpenCreator, onOpenHashtag, onTopicFollowChange, onRefresh, refreshing }: Props) {
  const [tab, setTab] = React.useState<"for-you" | "hashtags" | "people">("for-you");
  const [period, setPeriod] = React.useState<"24h" | "7d">("24h");
  const [filter, setFilter] = React.useState<"all" | "rising" | "emerging">("all");
  const [query, setQuery] = React.useState("");
  const [followed, setFollowed] = React.useState<string[]>([]);
  const [busyKey, setBusyKey] = React.useState("");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let live = true;
    if (!signedIn || !apiBase) { setFollowed([]); return; }
    fetch(apiBase + "/api/topics/follow", { credentials: "include", cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Followed topics are unavailable");
        return Array.isArray(data.topics) ? data.topics.map((item: any) => String(item.topic_name || item.topic || "")).filter(Boolean) : [];
      })
      .then(names => { if (live) setFollowed(names); })
      .catch(reason => { if (live) setError(reason instanceof Error ? reason.message : "Could not load followed topics"); });
    return () => { live = false; };
  }, [apiBase, signedIn]);

  const entries = React.useMemo<Entry[]>(() => [
    ...posts.map(post => ({
      key: post.url || post.id,
      title: post.title || "Community post",
      author: post.author || "Testagram creator",
      authorKey: post.authorUrl || post.author || "",
      profileUrl: post.authorUrl || "",
      published: post.published,
      source: "Blogger" as const,
      media: !!(post.image || post.video || post.images?.length),
      preview: post.image || post.images?.[0] || undefined,
    })),
    ...federatedPosts.map(post => ({
      key: post.url,
      title: post.title || "Fediverse post",
      author: post.author || post.handle || "Fediverse creator",
      authorKey: post.actorUrl || post.handle || "",
      profileUrl: post.actorUrl || "",
      published: post.published,
      source: "Fediverse" as const,
      media: !!post.attachments?.length,
      preview: post.attachments?.find(item => item.mediaType.startsWith("image/"))?.url,
    })),
  ].filter(entry => entry.key), [posts, federatedPosts]);

  const topics = React.useMemo<Topic[]>(() => {
    const signals = [
      ...posts.map(post => ({ id: post.id, url: post.url, title: post.title || "", labels: post.labels || [], published: post.published, authorKey: post.authorUrl || post.author, source: "blogger" })),
      ...federatedPosts.map(post => ({ id: post.url, url: post.url, title: post.title || "", labels: post.labels || [], published: post.published, authorKey: post.actorUrl || post.handle, source: "federation" })),
    ];
    const computed = rankTrendingVelocity(signals, {
      windowHours: period === "24h" ? 24 : 168,
      baselineDays: period === "24h" ? 7 : 14,
      minimumPosts: 2,
      minimumAuthors: 1,
      limit: 40,
    });
    const mediaByName = new Map<string, string[]>();
    const collectMedia = (labels: string[], urls: string[]) => {
      for (const label of labels) {
        const key = normalize(label);
        if (!key) continue;
        const current = mediaByName.get(key) || [];
        for (const url of urls) {
          if (url.startsWith("https://") && !current.includes(url) && current.length < 3) current.push(url);
        }
        mediaByName.set(key, current);
      }
    };
    for (const post of posts) collectMedia(post.labels || [], [post.image || "", ...(post.images || [])].filter(Boolean));
    for (const post of federatedPosts) collectMedia(post.labels || [], (post.attachments || []).filter(item => item.mediaType.startsWith("image/")).map(item => item.url));
    const media = (name: string) => mediaByName.get(normalize(name)) || [];
    if (period === "7d") return computed.map(item => ({
      name: item.display, count: item.currentPosts, rising: item.rising, emerging: item.emerging,
      velocity: item.velocityPerHour, authors: item.uniqueAuthors, score: item.score, mediaPreviews: media(item.display),
    }));
    const computedByName = new Map(computed.map(item => [normalize(item.display), item]));
    return trends.map(item => {
      const measured = computedByName.get(normalize(item.tag));
      return {
        name: item.tag,
        count: item.count,
        rising: !!item.rising,
        emerging: !!item.emerging,
        velocity: Number(item.velocityPerHour ?? measured?.velocityPerHour ?? 0),
        authors: measured?.uniqueAuthors ?? 0,
        score: measured?.score ?? item.count,
        mediaPreviews: media(item.tag),
      };
    });
  }, [period, trends, posts, federatedPosts]);

  const people = React.useMemo<Person[]>(() => {
    const cutoff = Date.now() - (period === "24h" ? 86_400_000 : 7 * 86_400_000);
    const byAuthor = new Map<string, Person>();
    const seen = new Set<string>();
    for (const entry of entries) {
      const publishedAt = timestamp(entry.published);
      if (!publishedAt || publishedAt < cutoff || publishedAt > Date.now() || seen.has(entry.key)) continue;
      seen.add(entry.key);
      const key = entry.authorKey || entry.author;
      const current = byAuthor.get(key) || { key, name: entry.author, url: entry.profileUrl, source: entry.source, posts: 0, latest: entry.published, media: 0 };
      current.posts += 1;
      current.media += Number(entry.media);
      if (publishedAt > timestamp(current.latest)) current.latest = entry.published;
      byAuthor.set(key, current);
    }
    return Array.from(byAuthor.values()).sort((a, b) => b.posts - a.posts || timestamp(b.latest) - timestamp(a.latest)).slice(0, 40);
  }, [entries, period]);

  const visibleTopics = React.useMemo(() => topics
    .filter(item => item.name.toLocaleLowerCase().includes(query.trim().replace(/^#/, "").toLocaleLowerCase()))
    .filter(item => filter === "all" || (filter === "rising" ? item.rising : item.emerging))
    .sort((a, b) => {
      if (tab === "for-you") {
        const followedBoost = Number(followed.some(name => normalize(name) === normalize(b.name))) - Number(followed.some(name => normalize(name) === normalize(a.name)));
        if (followedBoost) return followedBoost;
      }
      return Number(b.emerging) - Number(a.emerging) || Number(b.rising) - Number(a.rising) || b.score - a.score || b.count - a.count;
    }), [topics, query, filter, tab, followed]);

  const visiblePeople = people.filter(person => !query.trim() || (person.name + " " + person.source).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const followedKeys = new Set(followed.map(normalize));

  const toggleFollow = async (topic: Topic) => {
    if (!signedIn) { onSignIn(); return; }
    const key = normalize(topic.name);
    const isFollowing = followedKeys.has(key);
    setBusyKey(key); setError("");
    try {
      const response = await fetch(apiBase + "/api/topics/follow", {
        method: isFollowing ? "DELETE" : "POST", credentials: "include",
        headers: { "content-type": "application/json" }, body: JSON.stringify({ topic: topic.name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update followed topic");
      setFollowed(current => isFollowing ? current.filter(name => normalize(name) !== key) : [...current.filter(name => normalize(name) !== key), topic.name]);
      onTopicFollowChange(topic.name, !isFollowing);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update followed topic");
    } finally { setBusyKey(""); }
  };

  const totalPosts = entries.filter(entry => timestamp(entry.published) >= Date.now() - (period === "24h" ? 86_400_000 : 7 * 86_400_000)).length;
  const risingCount = topics.filter(topic => topic.rising).length;

  return <section className="trending-discovery" data-testid="trending-discovery" aria-label="Testagram trends and discovery">
    <header className="trending-discovery-hero">
      <div className="trending-hero-copy"><span className="trending-eyebrow">WHAT’S HAPPENING · PUBLIC CONVERSATIONS</span><h2>Trends for you. What’s moving right now?</h2><p>Catch the conversations people are joining, see the creators shaping them and jump into something worth talking about.</p><div className="trending-live-row"><span className={"trending-live-dot"+(refreshing?" is-refreshing":"")}></span><b>{refreshing?"Catching up with the community":"Discovery is ready"}</b><small>{entries.length.toLocaleString()} public posts in view</small><button type="button" onClick={onRefresh} disabled={refreshing}>{refreshing?"Refreshing…":"↻ Refresh"}</button></div></div>
      <div className="trending-hero-stats"><span><b>{compact(totalPosts)}</b><small>posts in this window</small></span><span><b>{topics.length}</b><small>topics detected</small></span><span><b>{risingCount}</b><small>rising topics</small></span></div>
    </header>

    <div className="trending-controls">
      <label className="trending-search"><span aria-hidden="true">⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder={tab === "people" ? "Search creators" : "Search topics and hashtags"} aria-label={tab === "people" ? "Search creators" : "Search topics and hashtags"}/>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">×</button>}</label>
      <div className="trending-period" role="group" aria-label="Trend time range"><button type="button" className={period === "24h" ? "active" : ""} onClick={() => setPeriod("24h")}>24 hours</button><button type="button" className={period === "7d" ? "active" : ""} onClick={() => setPeriod("7d")}>7 days</button></div>
    </div>

    <nav className="trending-tabs" aria-label="Trend categories">
      <button type="button" className={tab === "for-you" ? "active" : ""} onClick={() => setTab("for-you")}>✦ For you</button>
      <button type="button" className={tab === "hashtags" ? "active" : ""} onClick={() => setTab("hashtags")}># Hashtags</button>
      <button type="button" className={tab === "people" ? "active" : ""} onClick={() => setTab("people")}>♧ People <small>{people.length}</small></button>
    </nav>

    {error && <p className="trending-error" role="status">{error}</p>}
    {tab !== "people" && <>
      <div className="trending-filter-row" role="group" aria-label="Filter trends">
        <span>{tab === "for-you" ? "A mix of rising and relevant topics" : "Explore public hashtags across Testagram"}</span>
        <div><button type="button" className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All</button><button type="button" className={filter === "rising" ? "active" : ""} onClick={() => setFilter("rising")}>Rising</button><button type="button" className={filter === "emerging" ? "active" : ""} onClick={() => setFilter("emerging")}>Emerging</button></div>
      </div>
      {tab === "for-you" && <div className="trending-explainer"><b>Catch a conversation early</b><span>Rising topics are gaining activity against their recent baseline. Follow a hashtag to keep it close in your feed.</span></div>}
      <div className="trending-topic-list">
        {visibleTopics.map((item, index) => <article className="trending-topic-card" key={normalize(item.name)}>
          <button type="button" className="trending-topic-open" onClick={() => onOpenHashtag(item.name)}>
            <span className="trending-rank">{index + 1}</span><span className="trending-topic-main"><small>{item.emerging ? "✦ Emerging conversation" : item.rising ? "↗ Gaining momentum" : "Trending in Testagram"}</small><b>#{item.name}</b><span>{compact(item.count)} {period === "24h" ? "posts in 24h" : "posts in 7d"} · {item.authors} contributors</span></span>
            <span className="trending-topic-momentum">{item.velocity.toFixed(2)}<small>posts / hour</small></span>
          </button>
          {item.mediaPreviews.length>0&&<div className="trending-topic-media" aria-label="Recent public media in this topic">{item.mediaPreviews.map(url=><img key={url} src={url} alt="" loading="lazy" decoding="async"/>)}</div>}
          <div className="trending-topic-actions"><span>{item.rising ? "People are joining this conversation" : "A conversation worth exploring"}</span><button type="button" disabled={busyKey === normalize(item.name)} onClick={() => void toggleFollow(item)}>{busyKey === normalize(item.name) ? "Saving…" : followedKeys.has(normalize(item.name)) ? "✓ Following" : "＋ Follow"}</button><button type="button" onClick={() => onOpenHashtag(item.name)}>View posts →</button></div>
        </article>)}
      </div>
      {!visibleTopics.length && <p className="trending-empty">No topics match this view yet. Try another time range or filter, or explore all hashtags.</p>}
    </>}

    {tab === "people" && <section className="trending-people">
      <div className="trending-section-heading"><div><b>Creators shaping conversations</b><span>Public authors with recent activity in the selected time range.</span></div><small>{visiblePeople.length} creators</small></div>
      {visiblePeople.map((person, index) => <article className="trending-person-card" key={person.key}>
        <span className="trending-rank">{index + 1}</span><span className="trending-person-avatar">{person.name.trim().slice(0, 1).toLocaleUpperCase() || "T"}</span><span className="trending-person-copy"><b>{person.name}</b><small>{person.source} · {person.posts} posts · {person.media} media · active {relative(person.latest)}</small></span>
        {person.source === "Blogger" && person.url ? <button type="button" onClick={() => onOpenCreator(person.url)}>View profile →</button> : person.url ? <a href={person.url} target="_blank" rel="noreferrer">Open profile ↗</a> : <span className="trending-person-source">Public creator</span>}
      </article>)}
      {!visiblePeople.length && <p className="trending-empty">No public creators match this search and time range.</p>}
    </section>}

    <footer className="trending-discovery-footer">Signals are calculated from public posts currently loaded by Testagram across Blogger and visible Fediverse sources. Counts are discovery-session estimates, not platform-wide totals. Private profiles, blocked accounts and moderator-hidden posts are not included. Trends are not paid placements.</footer>
  </section>;
}
