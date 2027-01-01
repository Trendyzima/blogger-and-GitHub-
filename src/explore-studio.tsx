import React from "react";
import { ExploreDestinationDirectory } from "./home-feature-mosaic";
import "./explore-studio.css";
import "./home-feature-mosaic.css";
import type { SocialPost } from "./blogger";
import { rankSocialFeed } from "./social-feed-ranking.ts";
import { mixCommunityFeed, type FederatedDiscoveryPost } from "./organic-feed";
import { matchesAdvancedSearch, parseAdvancedSearchQuery } from "./advanced-search";

type DiscoveryPost = SocialPost;
type DiscoveryEntry = { source: "blogger"; post: SocialPost } | { source: "federation"; post: FederatedDiscoveryPost };

function safeRemoteUrl(value: string) { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443") ? url.toString() : ""; } catch { return ""; } }
function remoteMedia(post: FederatedDiscoveryPost) { return (post.attachments || []).map(item => ({ ...item, url: safeRemoteUrl(item.url), kind: String(item.mediaType || "").toLowerCase().startsWith("image/") || item.type === "Image" ? "image" : String(item.mediaType || "").toLowerCase().startsWith("video/") ? "video" : "other" })).filter(item => item.url && item.kind !== "other"); }

type DiscoveryCommunity = { id: string; name: string; topic?: string; members?: number; posts?: number };
type DiscoveryQuestion = { id: string; title: string; answers?: number; upvotes?: number };
type DiscoveryPage = { id: string; name: string; slug?: string; category?: string; followers?: number };
type DiscoveryCreator = { name: string; url: string; image?: string; posts: number; latest: string };
type DiscoveryTrend = { tag: string; count: number; rising?: boolean; emerging?: boolean; velocityPerHour?: number };

type SavedSearch = { id: string; name: string; query: string; created_at?: string; updated_at?: string };

type Props = {
  apiBase?: string;
  signedIn?: boolean;
  posts: DiscoveryPost[];
  federatedPosts?: FederatedDiscoveryPost[];
  mixWindow?: number;
  labels: string[];
  followedAuthors?: string[];
  followedTopics?: string[];
  mutedAuthors?: string[];
  mutedTopics?: string[];
  notInterestedIds?: string[];
  communities: DiscoveryCommunity[];
  questions: DiscoveryQuestion[];
  pages: DiscoveryPage[];
  creators: DiscoveryCreator[];
  trends: DiscoveryTrend[];
  onOpenPost: (post: DiscoveryPost) => void;
  onOpenHashtag: (tag: string) => void;
  onOpenCreator: (url: string) => void;
  onFollowCreator: (url: string, currentlyFollowing: boolean) => Promise<void>;
  onNavigate: (page: string, query?: string) => void;
  isModerator?: boolean;
  initialCategory?: ExploreCategory;
  hasMore: boolean;
  loadingMore: boolean;
  loadError: boolean;
  initialLoading?: boolean;
  onLoadMore: () => void;
};

type Mode = "for-you" | "fresh" | "visual" | "conversations";
type ExploreCategory = "explore" | "news" | "sports" | "entertainment";

const categoryTerms: Record<Exclude<ExploreCategory, "explore">, RegExp> = {
  news: /\b(news|breaking|politics?|government|election|court|parliament|county|president|minister|report|update)\b/i,
  sports: /\b(sport|football|soccer|premier[\s_-]*league|arsenal|chelsea|manchester|liverpool|mancity|basketball|rugby|athletics|cricket|tournament|match|player)\b/i,
  entertainment: /\b(entertainment|music|artist|celebrity|film|movie|series|gaming|game awards|concert|festival|actor|actress)\b/i,
};

const normalize = (value: string) =>
  value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const searchBodyText = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
const searchMentions = (value: string) => Array.from(searchBodyText(value).matchAll(/@([a-zA-Z0-9_.-]{2,80}(?:@[a-zA-Z0-9.-]{2,253})?)/g), match => match[1]);
const searchHashtags = (value: string) => Array.from(searchBodyText(value).matchAll(/#([\p{L}\p{N}_]{2,64})/gu), match => match[1]);
const hasContentLink = (value: string) => /<a\b[^>]*\bhref\s*=\s*["']https?:\/\//i.test(value) || /https?:\/\/[^\s<>"']+/i.test(value);

function discoveryEntryTitle(entry: DiscoveryEntry) {
  return entry.post.title || (entry.source === "blogger" ? "Community post" : "Community conversation");
}
function discoveryEntryAuthor(entry: DiscoveryEntry) {
  return entry.source === "blogger" ? entry.post.author || "Testagram creator" : entry.post.author || "Fediverse creator";
}
function discoveryEntryTime(entry: DiscoveryEntry) {
  const value = Date.parse(entry.post.published || "");
  if (!Number.isFinite(value)) return "Recently";
  const minutes = Math.max(1, Math.floor((Date.now() - value) / 60000));
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  if (minutes < 10080) return Math.floor(minutes / 1440) + "d";
  return new Date(value).toLocaleDateString();
}
function discoveryEntryImage(entry: DiscoveryEntry) {
  if (entry.source === "blogger") return entry.post.image || entry.post.images?.[0] || "";
  return remoteMedia(entry.post).find(item => item.kind === "image")?.url || "";
}
function discoveryEntrySource(entry: DiscoveryEntry) {
  return entry.source === "blogger" ? "BLOGGER · TESTAGRAM" : "FEDIVERSE · ORIGINAL SERVER";
}
function discoveryEntryHasVideo(entry: DiscoveryEntry) {
  return entry.source === "blogger" ? Boolean(entry.post.video) : remoteMedia(entry.post).some(item => item.kind === "video");
}
function discoveryEntryText(entry: DiscoveryEntry) {
  return entry.source === "blogger"
    ? [entry.post.title, entry.post.author, entry.post.html, ...(entry.post.labels || [])].join(" ")
    : [entry.post.title, entry.post.author, entry.post.handle, ...(entry.post.labels || [])].join(" ");
}
function discoveryEntryKey(entry: DiscoveryEntry) {
  return entry.source + ":" + entry.post.url;
}


export function ExploreStudio({
  apiBase = "", signedIn = false,
  posts, federatedPosts = [], mixWindow = 0, labels, communities, questions, pages, creators, trends, onOpenPost, onOpenHashtag, onOpenCreator, onFollowCreator, onNavigate, isModerator = false,
  hasMore, loadingMore, loadError, initialLoading = false, onLoadMore,
  followedAuthors = [], followedTopics = [], mutedAuthors = [], mutedTopics = [], notInterestedIds = [], initialCategory = "explore",
}: Props) {
  posts = Array.isArray(posts) ? posts : [];
  federatedPosts = Array.isArray(federatedPosts) ? federatedPosts : [];
  labels = Array.isArray(labels) ? labels : [];
  communities = Array.isArray(communities) ? communities : [];
  questions = Array.isArray(questions) ? questions : [];
  pages = Array.isArray(pages) ? pages : [];
  creators = Array.isArray(creators) ? creators : [];
  trends = Array.isArray(trends) ? trends : [];
  followedAuthors = Array.isArray(followedAuthors) ? followedAuthors : [];
  followedTopics = Array.isArray(followedTopics) ? followedTopics : [];
  mutedAuthors = Array.isArray(mutedAuthors) ? mutedAuthors : [];
  mutedTopics = Array.isArray(mutedTopics) ? mutedTopics : [];
  notInterestedIds = Array.isArray(notInterestedIds) ? notInterestedIds : [];
  const [mode, setMode] = React.useState<Mode>(initialCategory === "explore" ? "for-you" : "fresh");
  const [category, setCategory] = React.useState<ExploreCategory>(initialCategory);
  React.useEffect(() => { setCategory(initialCategory); setMode(initialCategory === "explore" ? "for-you" : "fresh"); setActiveTopic(""); }, [initialCategory]);
  const [query, setQuery] = React.useState("");
  const [savedSearches, setSavedSearches] = React.useState<SavedSearch[]>([]);
  const [savedSearchLoading, setSavedSearchLoading] = React.useState(false);
  const [savedSearchBusy, setSavedSearchBusy] = React.useState(false);
  const [saveSearchOpen, setSaveSearchOpen] = React.useState(false);
  const [saveSearchName, setSaveSearchName] = React.useState("");
  const [savedSearchError, setSavedSearchError] = React.useState("");
  const [savedSearchAvailable, setSavedSearchAvailable] = React.useState(false);
  const [activeTopic, setActiveTopic] = React.useState("");
  const [showAllTopics, setShowAllTopics] = React.useState(false);
  const [followBusyUrl, setFollowBusyUrl] = React.useState("");
  const [followError, setFollowError] = React.useState("");
  const loadMoreSentinelRef = React.useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = React.useRef(onLoadMore);
  React.useEffect(() => { onLoadMoreRef.current = onLoadMore; }, [onLoadMore]);
  const deferredQuery = React.useDeferredValue(query);
  const parsedSearch = React.useMemo(() => parseAdvancedSearchQuery(query), [query]);
  const deferredSearch = React.useMemo(() => parseAdvancedSearchQuery(deferredQuery), [deferredQuery]);
  React.useEffect(() => {
    let active = true;
    if (!signedIn) { setSavedSearches([]); setSavedSearchLoading(false); setSavedSearchAvailable(false); return () => { active = false; }; }
    setSavedSearchLoading(true);
    setSavedSearchAvailable(false);
    fetch(apiBase + "/api/saved-searches", { credentials: "include", cache: "no-store" })
      .then(async response => {
        if (response.status === 404) { if (active) { setSavedSearchAvailable(false); setSavedSearches([]); setSaveSearchOpen(false); setSavedSearchError(""); } return null; }
        const data = await response.json().catch(() => ({}));
        if (active) setSavedSearchAvailable(true);
        if (!response.ok) throw new Error(data.error || "Saved searches could not be loaded.");
        return Array.isArray(data.searches) ? data.searches as SavedSearch[] : [];
      })
      .then(items => { if (active && items) { setSavedSearches(items); setSavedSearchError(""); } })
      .catch(error => { if (active) setSavedSearchError(error instanceof Error ? error.message : "Saved searches could not be loaded."); })
      .finally(() => { if (active) setSavedSearchLoading(false); });
    return () => { active = false; };
  }, [apiBase, signedIn]);
  const saveCurrentSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = saveSearchName.trim(), savedQuery = query.trim();
    if (!signedIn || !savedSearchAvailable || !name || savedQuery.length < 2 || parsedSearch.invalid.length || savedSearchBusy) return;
    setSavedSearchBusy(true); setSavedSearchError("");
    try {
      const response = await fetch(apiBase + "/api/saved-searches", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, query: savedQuery }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.search?.id) throw new Error(data.error || "This search could not be saved.");
      setSavedSearches(previous => [data.search as SavedSearch, ...previous.filter(item => item.id !== data.search.id && item.query.toLocaleLowerCase() !== savedQuery.toLocaleLowerCase())].slice(0, 50));
      setSaveSearchName(""); setSaveSearchOpen(false);
    } catch (error) { setSavedSearchError(error instanceof Error ? error.message : "This search could not be saved."); }
    finally { setSavedSearchBusy(false); }
  };
  const removeSavedSearch = async (id: string) => {
    if (!signedIn || savedSearchBusy) return;
    setSavedSearchBusy(true); setSavedSearchError("");
    try {
      const response = await fetch(apiBase + "/api/saved-searches/" + encodeURIComponent(id), { method: "DELETE", credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "This saved search could not be removed.");
      setSavedSearches(previous => previous.filter(item => item.id !== id));
    } catch (error) { setSavedSearchError(error instanceof Error ? error.message : "This saved search could not be removed."); }
    finally { setSavedSearchBusy(false); }
  };

  const visibleEntries = React.useMemo(() => {
    const search = deferredSearch;
    const filteredBlogger = posts.filter((post) => {
      const bodyText = [post.title || "", post.html || ""].join(" ");
      const rawText = [post.title || "", post.author || "", post.html || "", ...(post.labels || [])].join(" ");
      const text = normalize(rawText);
      const matchesQuery = matchesAdvancedSearch(search, {
        text: rawText,
        author: post.author,
        mentions: searchMentions(bodyText),
        tags: [...(post.labels || []), ...searchHashtags(bodyText)],
        published: post.published,
        source: "blogger",
        hasMedia: Boolean(post.image || post.images?.length || post.video),
        hasVideo: Boolean(post.video),
        hasImage: Boolean(post.image || post.images?.length),
        hasAudio: /<audio\b|<source\b[^>]*type=["']audio\//i.test(post.html || ""),
        hasDocument: /href=["'][^"']+\.(?:pdf|docx?|pptx?|xlsx?)(?:[?#][^"']*)?["']/i.test(post.html || ""),
        hasLink: hasContentLink(post.html || ""),
      });
      const matchesCategory = category === "explore" || categoryTerms[category].test(text);
      const matchesTopic = !activeTopic || (post.labels || []).some((tag) => normalize(tag.replace(/^#/, "")) === normalize(activeTopic.replace(/^#/, ""))) ||
        normalize(searchBodyText([post.title || "", post.html || ""].join(" "))).includes(normalize(activeTopic));
      const hasVisual = Boolean(post.image || post.images?.length || post.video);
      return matchesQuery && matchesTopic && matchesCategory && (mode !== "visual" || hasVisual);
    });
    const filteredFederated = federatedPosts.filter((post) => {
      if (!safeRemoteUrl(post.url)) return false;
      const bodyText = post.title || "";
      const rawText = [post.title || "", post.author || "", post.handle || "", ...(post.labels || [])].join(" ");
      const text = normalize(rawText);
      const media = remoteMedia(post);
      const matchesQuery = matchesAdvancedSearch(search, {
        text: rawText,
        author: post.handle || post.author,
        mentions: searchMentions(bodyText),
        tags: [...(post.labels || []), ...searchHashtags(bodyText)],
        published: post.published,
        source: "federation",
        hasMedia: (post.attachments || []).some(item => Boolean(safeRemoteUrl(item.url))),
        hasVideo: media.some(item => item.kind === "video"),
        hasImage: media.some(item => item.kind === "image"),
        hasAudio: (post.attachments || []).some(item => safeRemoteUrl(item.url) && (String(item.mediaType || "").toLowerCase().startsWith("audio/") || item.type === "Audio")),
        hasDocument: (post.attachments || []).some(item => safeRemoteUrl(item.url) && (item.type === "Document" || /pdf|document|officedocument/i.test(String(item.mediaType || "")))),
        hasLink: hasContentLink(bodyText),
      });
      const matchesCategory = category === "explore" || categoryTerms[category].test(text);
      const matchesTopic = !activeTopic || (post.labels || []).some((tag) => normalize(tag.replace(/^#/, "")) === normalize(activeTopic.replace(/^#/, ""))) ||
        normalize(post.title || "").includes(normalize(activeTopic));
      const hasVisual = media.length > 0;
      return matchesQuery && matchesTopic && matchesCategory && (mode !== "visual" || hasVisual);
    });
    const mixed = mixCommunityFeed(filteredBlogger, filteredFederated, mixWindow);
    const ranked = rankSocialFeed(mixed.map((entry) => ({
      entry,
      id: entry.source === "blogger" ? entry.post.id : entry.post.url,
      title: entry.post.title,
      sourceKey: entry.source,
      canonicalUrl: entry.post.url,
      labels: entry.post.labels || [],
      published: entry.post.published,
      authorKey: entry.source === "blogger" ? entry.post.authorUrl || entry.post.author : entry.post.actorUrl,
      personalized: entry.source === "federation" ? entry.post.personalized : false,
      mediaType: entry.source === "blogger"
        ? entry.post.video ? "video" as const : (entry.post.image || entry.post.images?.length) ? "image" as const : "text" as const
        : remoteMedia(entry.post).some(item => item.kind === "video") ? "video" as const : remoteMedia(entry.post).length ? "image" as const : "text" as const,
    })), {
      followedAuthors, followedTopics, mutedAuthors, mutedTopics, notInterestedIds,
      maxPerAuthor: 2, maxPerTopic: 4, maxPerSource: 10, deduplicateNearDuplicates: true,
    }).map((item) => item.entry as DiscoveryEntry);
    if (mode === "fresh") {
      return [...ranked].sort((a, b) => {
        const aTime = Date.parse(a.post.published || ""), bTime = Date.parse(b.post.published || "");
        const safeATime = Number.isFinite(aTime) ? aTime : 0, safeBTime = Number.isFinite(bTime) ? bTime : 0;
        return safeBTime - safeATime || a.post.url.localeCompare(b.post.url);
      });
    }
    return ranked;
  }, [posts, federatedPosts, mixWindow, query, activeTopic, mode, category, followedAuthors, followedTopics, mutedAuthors, mutedTopics, notInterestedIds, deferredSearch]);

  const topicList = labels.filter((label) => label && label !== "All").slice(0, showAllTopics ? 30 : 12);
  const visibleCreators = creators.filter((creator) => !query || normalize(creator.name).includes(normalize(query))).slice(0, 8);
  const visibleTrends = trends.slice(0, 8);
  const categoryIntro = category === "news"
    ? { eyebrow: "COMMUNITY NEWS DESK", title: "The latest stories and public conversations", description: "Recent public updates from Testagram creators and federated communities. Every item keeps its original author and source attribution; this is a community discovery feed, not an independently verified newswire." }
    : category === "sports"
      ? { eyebrow: "SPORTS COMMUNITY", title: "Matches, teams and the people talking about them", description: "Discover public sports conversations, creator commentary and match-day media from across the community." }
      : category === "entertainment"
        ? { eyebrow: "CULTURE & ENTERTAINMENT", title: "What people are watching, making and sharing", description: "Find music, film, gaming and creator conversations with original publisher attribution." }
        : null;
  const categorySpotlight = category !== "explore";
  const spotlightLead = categorySpotlight ? visibleEntries[0] : undefined;
  const spotlightRecent = categorySpotlight ? visibleEntries.slice(1, 4) : [];
  const todayNewsEntries = category === "explore" && mode === "for-you"
    ? [...visibleEntries]
        .filter(entry => categoryTerms.news.test(normalize(discoveryEntryText(entry))))
        .sort((a, b) => Date.parse(b.post.published || "") - Date.parse(a.post.published || ""))
        .slice(0, 3)
    : [];
  const todayNewsKeys = new Set(todayNewsEntries.map(discoveryEntryKey));
  const categoryTrends = categorySpotlight
    ? trends.filter(trend => categoryTerms[category].test(trend.tag) || categoryTerms[category].test(normalize(trend.tag))).slice(0, 8)
    : [];
  const gridEntries = categorySpotlight
    ? visibleEntries.slice(4)
    : todayNewsEntries.length
      ? visibleEntries.filter(entry => !todayNewsKeys.has(discoveryEntryKey(entry)))
      : visibleEntries;
  const categoryDesk = category === "news"
    ? { kicker: "LEAD STORY", title: "In the conversation now", recentKicker: "LATEST DISCUSSIONS", recentTitle: "More from the community" }
    : category === "sports"
      ? { kicker: "MATCHDAY SPOTLIGHT", title: "The sports conversation", recentKicker: "LATEST MATCH TALK", recentTitle: "More from the stands" }
      : { kicker: "CULTURE SPOTLIGHT", title: "The story people are sharing", recentKicker: "LATEST CULTURE TALK", recentTitle: "More from the community" };
  const openDiscoveryEntry = (entry: DiscoveryEntry) => {
    if (entry.source === "blogger") onOpenPost(entry.post);
    else {
      const url = safeRemoteUrl(entry.post.url);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    }
  };
  React.useEffect(() => {
    if (mode === "conversations" || !hasMore || loadingMore || loadError || typeof IntersectionObserver === "undefined") return;
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    let requested = false;
    const observer = new IntersectionObserver(entries => {
      if (!requested && entries.some(entry => entry.isIntersecting)) {
        requested = true;
        onLoadMoreRef.current();
      }
    }, { rootMargin: "900px 0px", threshold: 0.01 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode, hasMore, loadingMore, loadError, visibleEntries.length]);
  const toggleCreatorFollow = async (url: string) => {
    if (!url || followBusyUrl) return;
    setFollowBusyUrl(url); setFollowError("");
    try { await onFollowCreator(url, followedAuthors.includes(url)); }
    catch (error) { setFollowError(error instanceof Error ? error.message : "Could not update follow"); }
    finally { setFollowBusyUrl(""); }
  };

  const modes: Array<{ id: Mode; label: string; description: string }> = [
    { id: "for-you", label: "For you", description: "A mix from across Testagram" },
    { id: "fresh", label: "Fresh", description: "Newest public conversations" },
    { id: "visual", label: "Visual", description: "Photos and videos" },
    { id: "conversations", label: "Communities", description: "Places to participate" },
  ];

  return (
    <section className="explore-studio" aria-label="Explore discovery studio" data-testid="explore-studio">
      <div className="explore-studio-head">
        <div>
          <span className="eyebrow">DISCOVERY STUDIO</span>
          <h2>{category === "news" ? "News worth following." : category === "sports" ? "The conversation beyond the score." : "Follow your curiosity."}</h2>
          <p>{category === "news" ? "Discover public reporting, local updates and community discussion while keeping original sources visible." : category === "sports" ? "Follow match-day conversations, teams, creators and sports communities." : "Find fresh voices, visual stories and conversations across Testagram."}</p>
        </div>
        <div className="explore-studio-head-actions"><button type="button" className="explore-studio-settings" onClick={() => onNavigate("settings")} aria-label="Open Explore settings" title="Explore settings">⚙</button><button type="button" className="explore-studio-reset" onClick={() => { setQuery(""); setActiveTopic(""); setMode("for-you"); setCategory("explore"); }}>
          Reset discovery
        </button></div>
      </div>

      <form className="explore-studio-search-form" role="search" onSubmit={(event) => { event.preventDefault(); const text = parsedSearch.terms.join(" ").trim(); if (text) onNavigate("search", text); }}>
        <label className="explore-studio-search">
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search posts · from:alice #Kenya has:video" aria-label="Search discovery posts and creators" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
        </label>
        {parsedSearch.terms.length > 0 && <button className="explore-studio-search-all" type="submit">Search all Testagram <span aria-hidden="true">→</span></button>}
      </form>
      <p className="explore-studio-search-help">Search operators: <code>from:handle</code> <code>to:handle</code> <code>#hashtag</code> <code>topic:name</code> <code>since:YYYY-MM-DD</code> <code>until:YYYY-MM-DD</code> <code>has:media|image|video|audio|document|link</code> <code>source:blogger|federation</code>. Filters apply to the loaded discovery window.</p>
      {parsedSearch.invalid.length > 0 && <p className="explore-studio-search-error" role="alert">Check these search filters: {parsedSearch.invalid.join(", ")}</p>}
      {query.trim() && parsedSearch.invalid.length === 0 && <p className="explore-studio-search-count" aria-live="polite">{visibleEntries.length.toLocaleString()} matching posts in the loaded discovery window</p>}
      {signedIn && savedSearchAvailable && <section className="explore-saved-searches" aria-label="Saved searches">
        <div className="explore-saved-search-head"><span>Saved searches</span><button type="button" disabled={!query.trim() || parsedSearch.invalid.length > 0 || savedSearchBusy} onClick={() => { setSaveSearchOpen(value => !value); setSavedSearchError(""); }}>＋ Save current search</button></div>
        {saveSearchOpen && <form className="explore-save-search-form" onSubmit={saveCurrentSearch}>
          <label>Search name<input value={saveSearchName} onChange={event => setSaveSearchName(event.target.value)} maxLength={60} placeholder="e.g. Kenya tech videos" required /></label>
          <div><button type="submit" disabled={savedSearchBusy || saveSearchName.trim().length < 1}>{savedSearchBusy ? "Saving…" : "Save search"}</button><button type="button" onClick={() => setSaveSearchOpen(false)}>Cancel</button></div>
        </form>}
        {savedSearchLoading && <p className="explore-saved-search-status">Loading your saved searches…</p>}
        {savedSearches.length > 0 && <div className="explore-saved-search-list">{savedSearches.map(item => <div className="explore-saved-search-item" key={item.id}><button type="button" className="explore-saved-search-run" onClick={() => setQuery(item.query)} title={item.query}><strong>{item.name}</strong><small>{item.query}</small></button><button type="button" className="explore-saved-search-delete" disabled={savedSearchBusy} onClick={() => void removeSavedSearch(item.id)} aria-label={"Delete saved search " + item.name}>×</button></div>)}</div>}
        {!savedSearchLoading && !savedSearches.length && <p className="explore-saved-search-status">Save useful searches to return to them later.</p>}
        {savedSearchError && <p className="explore-studio-search-error" role="alert">{savedSearchError}</p>}
      </section>}

      <nav className="explore-studio-primary-tabs" aria-label="Explore categories"><span className="explore-studio-category-label">Explore categories</span>
        <button type="button" aria-current={category === "explore" ? "page" : undefined} className={category === "explore" ? "is-active" : ""} onClick={() => onNavigate("explore")}>Explore</button>
        <button type="button" onClick={() => onNavigate("trending")}>↗ Trending</button>
        <button type="button" aria-current={category === "news" ? "page" : undefined} className={category === "news" ? "is-active" : ""} onClick={() => onNavigate("news")}>News</button>
        <button type="button" aria-current={category === "sports" ? "page" : undefined} className={category === "sports" ? "is-active" : ""} onClick={() => onNavigate("sports")}>Sports</button>
        <button type="button" aria-pressed={category === "entertainment"} className={category === "entertainment" ? "is-active" : ""} onClick={() => { setCategory("entertainment"); setMode("fresh"); }}>Entertainment</button>
      </nav>

      {category === "explore" && <ExploreDestinationDirectory onNavigate={onNavigate} isModerator={isModerator}/>}

      <div className="explore-studio-modes" role="tablist" aria-label="Discovery views">
        {modes.map((item) => (
          <button type="button" aria-pressed={mode === item.id} className={mode === item.id ? "is-active" : ""} key={item.id} onClick={() => setMode(item.id)}>
            <b>{item.label}</b><small>{item.description}</small>
          </button>
        ))}
      </div>

      <div className="explore-studio-topics">
        <div className="explore-studio-subhead">
          <div><span className="eyebrow">YOUR INTEREST GRAPH</span><h3>Explore a topic</h3></div>
          <button type="button" onClick={() => setShowAllTopics((value) => !value)}>{showAllTopics ? "Show less" : "More topics"}</button>
        </div>
        <div className="explore-studio-topic-list" role="group" aria-label="Explore topics">
          <button type="button" aria-pressed={!activeTopic} className={!activeTopic ? "is-active" : ""} onClick={() => setActiveTopic("")}>All interests</button>
          {topicList.map((topic) => (
            <button type="button" key={topic} aria-pressed={normalize(activeTopic) === normalize(topic)} className={normalize(activeTopic) === normalize(topic) ? "is-active" : ""} onClick={() => setActiveTopic(topic)}>#{topic}</button>
          ))}
        </div>
      </div>

      {categoryIntro && mode !== "conversations" && <section className={"explore-studio-category-intro explore-studio-category-" + category} aria-label={category + " discovery"}>
        <div><span className="eyebrow">{categoryIntro.eyebrow}</span><h3>{categoryIntro.title}</h3><p>{categoryIntro.description}</p></div>
        <span className="explore-studio-category-count">{visibleEntries.length.toLocaleString()} public posts in this loaded window</span>
      </section>}
      {todayNewsEntries.length > 0 && <section className="explore-studio-today-news" aria-label="Today's public news conversations">
        <div className="explore-studio-news-heading"><div><span className="eyebrow">WHAT'S HAPPENING</span><h3>Today’s news</h3></div><button type="button" onClick={() => { setCategory("news"); setMode("fresh"); }}>See all news →</button></div>
        <div className="explore-studio-today-news-list">
          {todayNewsEntries.map((entry) => <button type="button" className="explore-studio-news-row" key={discoveryEntryKey(entry)} onClick={() => openDiscoveryEntry(entry)}>
            {discoveryEntryImage(entry) ? <img src={discoveryEntryImage(entry)} alt="" loading="lazy" decoding="async" referrerPolicy={entry.source === "federation" ? "no-referrer" : undefined}/> : <span className="explore-studio-news-row-placeholder">{discoveryEntryHasVideo(entry) ? "▶" : "T"}</span>}
            <span><b>{discoveryEntryTitle(entry)}</b><small>{discoveryEntryAuthor(entry)} · {discoveryEntryTime(entry)} · {discoveryEntrySource(entry)}</small></span><i aria-hidden="true">↗</i>
          </button>)}
        </div>
      </section>}
      {categorySpotlight && mode !== "conversations" && spotlightLead && <section className={"explore-studio-news-desk explore-studio-category-desk explore-studio-category-desk-" + category} aria-label={category + " featured public conversations"}>
        <div className="explore-studio-news-heading"><div><span className="eyebrow">{categoryDesk.kicker}</span><h3>{categoryDesk.title}</h3></div><span>Original sources preserved</span></div>
        <button type="button" className="explore-studio-news-lead" onClick={() => openDiscoveryEntry(spotlightLead)}>
          {discoveryEntryImage(spotlightLead) ? <img src={discoveryEntryImage(spotlightLead)} alt="" loading="lazy" decoding="async" referrerPolicy={spotlightLead.source === "federation" ? "no-referrer" : undefined}/> : <span className="explore-studio-news-placeholder">{discoveryEntryHasVideo(spotlightLead) ? "▶ VIDEO STORY" : "TESTAGRAM COMMUNITY"}</span>}
          <span className="explore-studio-news-lead-copy"><small>{discoveryEntrySource(spotlightLead)} · {discoveryEntryTime(spotlightLead)}</small><b>{discoveryEntryTitle(spotlightLead)}</b><span>{discoveryEntryAuthor(spotlightLead)} · Open original conversation →</span></span>
        </button>
        {spotlightRecent.length > 0 && <div className="explore-studio-news-recent"><div className="explore-studio-news-heading"><div><span className="eyebrow">{categoryDesk.recentKicker}</span><h3>{categoryDesk.recentTitle}</h3></div></div>
          {spotlightRecent.map((entry) => <button type="button" className="explore-studio-news-row" key={discoveryEntryKey(entry)} onClick={() => openDiscoveryEntry(entry)}>
            {discoveryEntryImage(entry) ? <img src={discoveryEntryImage(entry)} alt="" loading="lazy" decoding="async" referrerPolicy={entry.source === "federation" ? "no-referrer" : undefined}/> : <span className="explore-studio-news-row-placeholder">{discoveryEntryHasVideo(entry) ? "▶" : "T"}</span>}
            <span><b>{discoveryEntryTitle(entry)}</b><small>{discoveryEntryAuthor(entry)} · {discoveryEntryTime(entry)}</small><small className="explore-studio-post-source">{discoveryEntrySource(entry)}</small></span><i aria-hidden="true">↗</i>
          </button>)}
        </div>}
      </section>}
      {categorySpotlight && mode !== "conversations" && <section className="explore-studio-category-trends" aria-label={"Trending " + category + " topics"}>
        <div className="explore-studio-news-heading"><div><span className="eyebrow">LIVE TOPIC SIGNALS</span><h3>{category === "sports" ? "Trending in sports" : category === "entertainment" ? "Trending in entertainment" : "News topics gaining attention"}</h3></div><button type="button" onClick={() => onNavigate("trending")}>All trends →</button></div>
        {categoryTrends.length ? <div className="explore-studio-trend-list">{categoryTrends.map(trend => <button type="button" key={trend.tag} onClick={() => onOpenHashtag(trend.tag)}><b>#{trend.tag}</b><small>{Number(trend.count || 0).toLocaleString()} posts{trend.rising ? " · Rising" : trend.emerging ? " · Emerging" : ""}</small></button>)}</div> : <p className="explore-studio-empty">Topic momentum appears here when matching public conversations build.</p>}
      </section>}
      {mode === "for-you" && <section className="explore-studio-trend-strip" aria-label="Trending conversations">
        <div className="explore-studio-subhead"><div><span className="eyebrow">LIVE COMMUNITY SIGNALS</span><h3>Conversations gaining momentum</h3></div><button type="button" onClick={() => onNavigate("trending")}>See all trends →</button></div>
        <div className="explore-studio-trend-list">{visibleTrends.map((trend) => <button type="button" key={trend.tag} onClick={() => setActiveTopic(trend.tag)}><b>#{trend.tag}</b><small>{Number(trend.count || 0).toLocaleString()} posts{trend.rising ? " · Rising" : trend.emerging ? " · Emerging" : ""}</small></button>)}</div>
        {!visibleTrends.length && <p className="explore-studio-empty">Trending topics appear as public conversations arrive.</p>}
      </section>}
      {mode !== "conversations" && <section className="explore-studio-creators" aria-label="Creator discovery">
        <div className="explore-studio-subhead"><div><span className="eyebrow">CREATOR SPOTLIGHT</span><h3>People worth following</h3></div><button type="button" onClick={() => onNavigate("people")}>Discover everyone →</button></div>
        <div className="explore-studio-creator-grid">{visibleCreators.map((creator) => {
          const following = followedAuthors.includes(creator.url);
          return <article className="explore-studio-creator" key={creator.url}>
            <button type="button" className="explore-studio-creator-open" onClick={() => onOpenCreator(creator.url)} aria-label={"Open " + creator.name + " profile"}>
              {creator.image ? <img src={creator.image} alt="" loading="lazy" decoding="async"/> : <span className="explore-studio-creator-avatar">{creator.name.slice(0,1).toUpperCase()}</span>}
              <b>{creator.name}</b><small>{Number(creator.posts || 0).toLocaleString()} public posts</small>
            </button>
            <button type="button" className="explore-studio-creator-follow" aria-pressed={following} disabled={followBusyUrl === creator.url} onClick={() => void toggleCreatorFollow(creator.url)}>
              {followBusyUrl === creator.url ? "Saving…" : following ? "Following" : "Follow"}
            </button>
          </article>;
        })}</div>
        {followError && <p className="explore-studio-follow-error" role="status">{followError}</p>}
        {!visibleCreators.length && <p className="explore-studio-empty">Creator profiles will appear as public posts are discovered.</p>}
      </section>}
      {mode === "conversations" ? (
        <div className="explore-studio-directory">
          <section><header><div><span className="eyebrow">COMMUNITY SPACES</span><h3>Find your people</h3></div><button type="button" onClick={() => onNavigate("communities")}>All communities →</button></header>
            {communities.map((item) => <button type="button" className="explore-studio-directory-row" key={item.id} onClick={() => onNavigate("communities")}><b>{item.name}</b><small>{item.topic || "Community"} · {Number(item.members || 0).toLocaleString()} members · {Number(item.posts || 0).toLocaleString()} posts</small></button>)}
            {!communities.length && <p className="explore-studio-empty">New public communities will appear here.</p>}
          </section>
          <section><header><div><span className="eyebrow">OPEN QUESTIONS</span><h3>Knowledge worth sharing</h3></div><button type="button" onClick={() => onNavigate("questions")}>All questions →</button></header>
            {questions.map((item) => <button type="button" className="explore-studio-directory-row" key={item.id} onClick={() => onNavigate("questions")}><b>{item.title}</b><small>{Number(item.answers || 0).toLocaleString()} answers · {Number(item.upvotes || 0).toLocaleString()} helpful votes</small></button>)}
            {!questions.length && <p className="explore-studio-empty">Questions from the community will appear here.</p>}
          </section>
          <section><header><div><span className="eyebrow">PUBLICATIONS</span><h3>Independent voices</h3></div><button type="button" onClick={() => onNavigate("pages")}>All Pages →</button></header>
            {pages.map((item) => <button type="button" className="explore-studio-directory-row" key={item.id} onClick={() => onNavigate("pages")}><b>{item.name}</b><small>{item.category || "Public Page"} · {Number(item.followers || 0).toLocaleString()} followers</small></button>)}
            {!pages.length && <p className="explore-studio-empty">Publications will appear here as Pages become active.</p>}
          </section>
        </div>
      ) : (
        <div className="explore-studio-results">
          <div className="explore-studio-subhead">
            <div><span className="eyebrow">{mode === "visual" ? "VISUAL STORIES" : mode === "fresh" ? "LATEST DISCOVERIES" : "COMMUNITY MIX"}</span><h3>{mode === "visual" ? "See what people are sharing" : mode === "fresh" ? "Fresh from the community" : "Worth a closer look"}</h3></div>
            <span>{visibleEntries.length} posts</span>
          </div>
          {gridEntries.length ? <div className="explore-studio-post-grid" data-category={category}>
            {gridEntries.map((entry) => entry.source === "blogger" ? <button type="button" className="explore-studio-post" data-source="blogger" data-media-kind={entry.post.video ? "video" : entry.post.image || entry.post.images?.length ? "image" : "text"} key={"blogger:" + entry.post.url} onClick={() => onOpenPost(entry.post)} aria-label={`Open ${entry.post.title || "community post"} by ${entry.post.author || "Testagram creator"}`}>
              {entry.post.image || entry.post.images?.[0] ? <img src={entry.post.image || entry.post.images?.[0]} alt="" loading="lazy" decoding="async" /> : <span className="explore-studio-post-placeholder">{entry.post.video ? "▶ VIDEO" : "✦ TESTAGRAM"}</span>}
              {entry.post.video && <span className="explore-studio-post-play" aria-hidden="true">▶</span>}
              <span className="explore-studio-post-copy"><b>{entry.post.title || "Community post"}</b><small>{entry.post.author || "Testagram creator"}{entry.post.video ? " · Video" : entry.post.image || entry.post.images?.length ? " · Photo" : " · Post"}</small><small className="explore-studio-post-source">BLOGGER · TESTAGRAM</small></span>
            </button> : <a className="explore-studio-post" data-source="federation" data-media-kind={remoteMedia(entry.post).some(item => item.kind === "video") ? "video" : remoteMedia(entry.post).length ? "image" : "text"} key={"federation:" + entry.post.url} href={safeRemoteUrl(entry.post.url)} target="_blank" rel="noopener noreferrer" aria-label={`Open original post by ${entry.post.author || "Fediverse creator"}`}>
              {remoteMedia(entry.post).find(item => item.kind === "image") ? <img src={remoteMedia(entry.post).find(item => item.kind === "image")!.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/> : <span className="explore-studio-post-placeholder">{remoteMedia(entry.post).some(item => item.kind === "video") ? "▶ VIDEO" : "✦ FEDIVERSE"}</span>}
              {remoteMedia(entry.post).some(item => item.kind === "video") && <span className="explore-studio-post-play" aria-hidden="true">▶</span>}
              <span className="explore-studio-post-copy"><b>{entry.post.title || "Community conversation"}</b><small>{entry.post.author || "Fediverse creator"} · {entry.post.handle || "Public server"}</small><small className="explore-studio-post-source">FEDIVERSE · ORIGINAL SERVER ↗</small></span>
            </a>)}
          </div> : visibleEntries.length ? null : initialLoading ? <div className="explore-studio-skeleton-grid" aria-label="Loading discoveries">{Array.from({ length: 6 }, (_, index) => <div className="explore-studio-skeleton" key={index}><span/><i/><i/></div>)}</div> : <div className="explore-studio-empty-state"><b>No matching discoveries yet</b><p>Try another topic, switch discovery views or clear your search to see more of Testagram.</p><button type="button" onClick={() => { setQuery(""); setActiveTopic(""); setMode("for-you"); }}>Clear filters</button></div>}
          <div ref={loadMoreSentinelRef} className="explore-studio-pagination" data-testid="explore-pagination" role="status" aria-live="polite">{loadingMore ? <span><i className="explore-studio-spinner"/> Loading more discoveries…</span> : loadError ? <button type="button" onClick={() => onLoadMoreRef.current()}>Retry loading discoveries</button> : hasMore && typeof IntersectionObserver === "undefined" ? <button type="button" onClick={() => onLoadMoreRef.current()}>Load more discoveries</button> : hasMore ? <span>Keep exploring · more public posts are on the way</span> : visibleEntries.length ? <span>You’re all caught up</span> : null}</div>
        </div>
      )}

      <div className="explore-studio-bottom">
        <div><span className="eyebrow">MORE TO DISCOVER</span><b>Creators, publications and curated spaces</b></div>
        <div><button type="button" onClick={() => onNavigate("people")}>People</button><button type="button" onClick={() => onNavigate("pages")}>Pages</button><button type="button" onClick={() => onNavigate("feeds")}>Custom feeds</button><button type="button" onClick={() => onNavigate("curation")}>Starter packs</button></div>
      </div>
    </section>
  );
}
