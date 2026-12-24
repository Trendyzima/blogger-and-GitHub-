import React from "react";
import "./social-desk.css";
import type { SocialPost } from "./blogger";
import type { CommunityFeedEntry, FederatedDiscoveryPost } from "./organic-feed";
import type { NotificationItem } from "./notification-center";

type ColumnKind = "home" | "federation" | "notifications" | "trending" | "saved" | "saved-searches" | "feeds" | "communities" | "questions";
type DeskColumn = { id: string; kind: ColumnKind };
type Trend = { tag: string; count?: number; rising?: boolean; emerging?: boolean; velocityPerHour?: number };
type Feed = { id: string; name: string; description?: string; followers?: number };
type Community = { id: string; name?: string; title?: string; description?: string; members?: number; member_count?: number; members_count?: number };
type Question = { id: string; title: string; body?: string; display_name?: string; created_at?: string; topics?: string };
type SavedSearch = { id: string; name: string; query: string; created_at?: string; updated_at?: string };
type Props = {
  accountKey: string;
  apiBase: string;
  entries: Array<CommunityFeedEntry & { feedReason?: string[] }>;
  federatedPosts: FederatedDiscoveryPost[];
  notifications: NotificationItem[];
  trends: Trend[];
  savedKeys: string[];
  posts: SocialPost[];
  feeds: Feed[];
  communities: Community[];
  questions: Question[];
  onOpenCommunity: (communityId: string) => void;
  onOpenQuestion: (question: Question) => void;
  onOpenPost: (post: SocialPost) => void;
  onOpenFederated: (url: string) => void;
  onOpenNotification: (notification: NotificationItem) => void;
  onOpenHashtag: (tag: string) => void;
  onOpenFeed: (feedId: string) => void;
  onOpenSavedSearch: (query: string) => void;
  onRefresh: () => void;
  onRefreshNotifications: () => Promise<void>;
  renderActors: (notification: NotificationItem) => React.ReactNode;
  onLike: (post: SocialPost) => void;
  onReply: (post: SocialPost) => void;
  onRepost: (post: SocialPost) => void;
  onShare: (post: SocialPost) => void;
  onOpenCreator: (url: string) => void;
  onCreatePost: () => void;
  reactionState: Record<string, { count: number; liked: boolean }>;
  repostState: Record<string, { count: number; reposted: boolean }>;
  commentCounts: Record<string, number>;
  timeAgo: (value: string) => string;
};

const OPTIONS: Array<{ kind: ColumnKind; label: string; description: string }> = [
  { kind: "home", label: "For you", description: "Your unified social timeline" },
  { kind: "federation", label: "Fediverse", description: "Federated public conversations" },
  { kind: "notifications", label: "Notifications", description: "Grouped account activity" },
  { kind: "trending", label: "Trending", description: "Topics gaining momentum" },
  { kind: "saved", label: "Saved posts", description: "Your saved conversations" },
  { kind: "saved-searches", label: "Saved searches", description: "Your saved discovery queries" },
  { kind: "feeds", label: "Custom feeds", description: "Your followed and curated timelines" },
  { kind: "communities", label: "Communities", description: "Topic-led spaces and groups" },
  { kind: "questions", label: "Questions", description: "Knowledge and expert answers" },
];
const DEFAULT_COLUMNS: DeskColumn[] = [
  { id: "home", kind: "home" },
  { id: "notifications", kind: "notifications" },
  { id: "trending", kind: "trending" },
];
const MAX_COLUMNS = 8;

function normalizeColumns(value: unknown): DeskColumn[] | null {
  if (!Array.isArray(value) || value.length > MAX_COLUMNS) return null;
  const ids = new Set<string>();
  const kinds = new Set<ColumnKind>();
  const result: DeskColumn[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as { id?: unknown; kind?: unknown };
    if (typeof candidate.id !== "string" || !/^[a-z][a-z0-9-]{0,95}$/.test(candidate.id)) continue;
    if (typeof candidate.kind !== "string" || !OPTIONS.some(option => option.kind === candidate.kind)) continue;
    const kind = candidate.kind as ColumnKind;
    if (ids.has(candidate.id) || kinds.has(kind)) continue;
    ids.add(candidate.id);
    kinds.add(kind);
    result.push({ id: candidate.id, kind });
  }
  return result;
}
function readColumns(key: string): DeskColumn[] {
  try {
    const normalized = normalizeColumns(JSON.parse(localStorage.getItem(key) || "null"));
    return normalized ?? DEFAULT_COLUMNS;
  } catch {
    return DEFAULT_COLUMNS;
  }
}
function mergeColumns(base: DeskColumn[], local: DeskColumn[], remote: DeskColumn[]): DeskColumn[] {
  const baseIds = new Set(base.map(column => column.id));
  const localIds = new Set(local.map(column => column.id));
  const remoteIds = new Set(remote.map(column => column.id));
  const baseOrder = base.filter(column => localIds.has(column.id)).map(column => column.id).join("|");
  const localOrder = local.filter(column => baseIds.has(column.id)).map(column => column.id).join("|");
  const remoteBaseOrder = remote.filter(column => baseIds.has(column.id)).map(column => column.id).join("|");
  const localReordered = localOrder !== baseOrder;
  const remoteReordered = remoteBaseOrder !== base.filter(column => remoteIds.has(column.id)).map(column => column.id).join("|");
  const byId = new Map([...remote, ...local].map(column => [column.id, column]));
  const order = localReordered || !remoteReordered ? local.map(column => column.id) : remote.map(column => column.id);
  const mergedIds = [...order, ...remote.map(column => column.id), ...local.map(column => column.id)];
  const deletedLocally = new Set(base.filter(column => !localIds.has(column.id)).map(column => column.id));
  const deletedRemotely = new Set(base.filter(column => !remoteIds.has(column.id)).map(column => column.id));
  const result: DeskColumn[] = [];
  const seenKinds = new Set<ColumnKind>();
  for (const id of mergedIds) {
    if (deletedLocally.has(id) || deletedRemotely.has(id)) continue;
    const column = byId.get(id);
    if (!column || result.some(item => item.id === id) || seenKinds.has(column.kind)) continue;
    result.push(column);
    seenKinds.add(column.kind);
    if (result.length === MAX_COLUMNS) break;
  }
  return result;
}
function makeId(kind: ColumnKind): string {
  return kind + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
}
function columnLabel(kind: ColumnKind): string {
  return OPTIONS.find(option => option.kind === kind)?.label || "Timeline";
}
function normalizeSavedSearches(value: unknown): SavedSearch[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item: any) => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.query === "string" && item.name.length <= 60 && item.query.length <= 240).slice(0, 50) as SavedSearch[];
}
function excerpt(value: string, limit = 150): string {
  const container = document.createElement("div");
  container.innerHTML = value;
  container.querySelectorAll("script,style,iframe,object,embed,noscript,svg,form,ins,.adsbygoogle,[data-ad],[id*=ad-container i],[id*=google_ads i],[class*=advert i],[aria-label*=advert i]").forEach(node => node.remove());
  const text = (container.textContent || "")
    .replace(/\(?\s*AdProvider\s*=\s*window\.AdProvider[\s\S]{0,300}?\)\s*\.push\s*\([^)]*\)\s*;?/gi, " ")
    .replace(/window\.AdProvider[\s\S]{0,300}?(?:;|$)/gi, " ")
    .replace(/(?:adsbygoogle|googletag\.cmd|googletag\.pubads|document\.write)\s*(?:\.|\[|\()[\s\S]{0,220}?(?:;|$)/gi, " ")
    .replace(/https?:\/\/(?:pagead2\.googlesyndication\.com|googleads\.g\.doubleclick\.net)[^\s]*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? text.slice(0, limit - 1) + "…" : text;
}

function isDirectBloggerVideo(value?: string): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const bloggerHost = host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") || host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com");
    return url.protocol === "https:" && bloggerHost && /\.(mp4|m4v|webm|ogg|ogv)$/i.test(url.pathname);
  } catch { return false; }
}

function EntryButton({ entry, onOpenPost, onOpenFederated, onLike, onReply, onRepost, onShare, onOpenCreator, reactionState, repostState, commentCounts, timeAgo }: {
  entry: CommunityFeedEntry & { feedReason?: string[] };
  onOpenPost: (post: SocialPost) => void;
  onOpenFederated: (url: string) => void;
  onLike: (post: SocialPost) => void;
  onReply: (post: SocialPost) => void;
  onRepost: (post: SocialPost) => void;
  onShare: (post: SocialPost) => void;
  onOpenCreator: (url: string) => void;
  reactionState: Record<string, { count: number; liked: boolean }>;
  repostState: Record<string, { count: number; reposted: boolean }>;
  commentCounts: Record<string, number>;
  timeAgo: (value: string) => string;
}) {
  const bloggerPost = entry.source === "blogger" ? entry.post : null;
  const author = entry.post.author || "Testagram member";
  const authorImage = bloggerPost?.authorImage;
  const federatedPost = entry.source === "federation" ? entry.post : null;
  const image = bloggerPost?.images?.[0] || bloggerPost?.image;
  const description = bloggerPost ? excerpt(bloggerPost.html, 260) : excerpt(entry.post.title, 180);
  const key = bloggerPost?.url || "";
  const reaction = key ? reactionState[key] : undefined;
  const repost = key ? repostState[key] : undefined;
  const comments = key ? commentCounts[key] : undefined;
  const directVideo = isDirectBloggerVideo(bloggerPost?.video);
  return <article className={"social-desk-entry " + (entry.source === "federation" ? "is-federated" : "is-blogger")} data-post-key={key || undefined}>
    <div className="social-desk-entry-content">
      <header className="social-desk-entry-meta">
        <button type="button" className="social-desk-entry-avatar-button" onClick={() => bloggerPost ? onOpenCreator(bloggerPost.authorUrl) : onOpenFederated(entry.post.url)} aria-label={"Open " + author + " profile"}>
          {authorImage ? <img className="social-desk-entry-avatar" src={authorImage} alt="" loading="lazy"/> : <span className="social-desk-entry-avatar-fallback">{author.slice(0,1).toUpperCase()}</span>}
        </button>
        <span className="social-desk-entry-byline"><b>{author}</b><time>{timeAgo(entry.post.published)}</time></span>
        <i>{entry.source === "blogger" ? "On Testagram" : "Fediverse"}</i>
      </header>
      <button type="button" className="social-desk-entry-open" onClick={() => bloggerPost ? onOpenPost(bloggerPost) : onOpenFederated(entry.post.url)}>
        <strong>{entry.post.title || "Untitled post"}</strong>
        {description && <span className="social-desk-entry-excerpt">{description}</span>}
        {directVideo && bloggerPost?.video && <span className="social-desk-video-frame" onClick={event => event.stopPropagation()}><video controls playsInline preload="metadata" poster={image} src={bloggerPost.video}/></span>}
        {!!image && <span className="social-desk-entry-gallery"><img src={image} alt={entry.post.title || "Post image"} loading="lazy"/>{!!bloggerPost?.images?.length && bloggerPost.images.length > 1 && <small>＋{bloggerPost.images.length - 1} more photos</small>}</span>}
        {bloggerPost?.video && !directVideo && <span className="social-desk-native-video-link"><span aria-hidden="true">▶</span><b>Open native video player</b><small>Blogger-hosted video · Testagram playback</small></span>}
        {entry.source === "federation" && !!entry.post.attachments?.length && <span className="social-desk-entry-excerpt">{entry.post.attachments.length} federated media attachment{entry.post.attachments.length===1?"":"s"} · Open conversation to view</span>}
        {!!entry.post.labels?.length && <span className="social-desk-entry-tags">{entry.post.labels.slice(0, 3).map(tag => <small key={tag}>#{tag}</small>)}</span>}
      </button>
      {!!entry.feedReason?.length && <details className="social-desk-feed-reason"><summary>Why am I seeing this?</summary><ul>{entry.feedReason.slice(0, 6).map((reason, index) => <li key={index}>{reason}</li>)}</ul></details>}
      <footer className="social-desk-entry-actions" aria-label="Post engagement">
        {bloggerPost ? <>
          <button type="button" className={reaction?.liked ? "is-active" : ""} onClick={() => onLike(bloggerPost)} aria-label={reaction?.liked ? "Unlike post" : "Like post"} aria-pressed={!!reaction?.liked}><span aria-hidden="true">♡</span><b>{Number(reaction?.count || 0).toLocaleString()}</b><small>Like</small></button>
          <button type="button" onClick={() => onReply(bloggerPost)} aria-label="Reply to post"><span aria-hidden="true">◯</span><b>{Number(comments || 0).toLocaleString()}</b><small>Reply</small></button>
          <button type="button" className={repost?.reposted ? "is-active" : ""} onClick={() => onRepost(bloggerPost)} aria-label={repost?.reposted ? "Undo repost" : "Repost"} aria-pressed={!!repost?.reposted}><span aria-hidden="true">↻</span><b>{Number(repost?.count || 0).toLocaleString()}</b><small>Repost</small></button>
          <button type="button" onClick={() => onShare(bloggerPost)} aria-label="Share post"><span aria-hidden="true">↗</span><small>Share</small></button>
        </> : <>
          <span><b>{Number(federatedPost?.likes || 0).toLocaleString()}</b><small>Likes</small></span>
          <span><b>{Number(federatedPost?.replies || 0).toLocaleString()}</b><small>Replies</small></span>
          <span><b>{Number(federatedPost?.reposts || 0).toLocaleString()}</b><small>Boosts</small></span>
          <button type="button" onClick={() => onOpenFederated(entry.post.url)}><span aria-hidden="true">↗</span><small>Open</small></button>
        </>}
      </footer>
    </div>
  </article>;
}

export function SocialDesk({
  accountKey, apiBase, entries, federatedPosts, notifications, trends, savedKeys, posts, feeds, communities, questions,
  onOpenCommunity, onOpenQuestion, onOpenPost, onOpenFederated, onOpenNotification, onOpenHashtag, onOpenFeed, onOpenSavedSearch, onRefresh, onRefreshNotifications,
  renderActors, onLike, onReply, onRepost, onShare, onOpenCreator, onCreatePost, reactionState, repostState, commentCounts, timeAgo,
}: Props) {
  const storageKey = "testagram:social-desk:v1:" + encodeURIComponent(accountKey || "anonymous");
  const syncEnabled = !!apiBase && !!accountKey && accountKey !== "anonymous";
  type LayoutState = {
    key: string;
    columns: DeskColumn[];
    baseColumns: DeskColumn[];
    version: number;
    hydrated: boolean;
    dirty: boolean;
    syncState: "loading" | "synced" | "saving" | "offline" | "local";
  };
  const [layout, setLayout] = React.useState<LayoutState>(() => {
    const local = readColumns(storageKey);
    return { key: storageKey, columns: local, baseColumns: local, version: 0, hydrated: !syncEnabled, dirty: false, syncState: syncEnabled ? "loading" : "local" };
  });
  const columns = layout.key === storageKey ? layout.columns : readColumns(storageKey);
  const [addKind, setAddKind] = React.useState<ColumnKind>("saved");
  const [draggedId, setDraggedId] = React.useState("");
  const addSelect = React.useRef<HTMLSelectElement | null>(null);
  const columnRefs = React.useRef<Record<string, HTMLElement | null>>({});
  const [savedSearches, setSavedSearches] = React.useState<SavedSearch[]>([]);

  React.useEffect(() => {
    if (!syncEnabled) { setSavedSearches([]); return; }
    const controller = new AbortController();
    setSavedSearches([]);
    fetch(apiBase.replace(/\/+$/, "") + "/api/saved-searches", {
      credentials: "include", cache: "no-store", headers: { accept: "application/json" }, signal: controller.signal,
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Saved searches could not be loaded");
      setSavedSearches(normalizeSavedSearches(data.searches));
    }).catch(() => { if (!controller.signal.aborted) setSavedSearches([]); });
    return () => controller.abort();
  }, [apiBase, accountKey, syncEnabled]);

  React.useEffect(() => {
    const local = readColumns(storageKey);
    if (!syncEnabled) {
      setLayout({ key: storageKey, columns: local, baseColumns: local, version: 0, hydrated: true, dirty: false, syncState: "local" });
      return;
    }
    const controller = new AbortController();
    setLayout({ key: storageKey, columns: local, baseColumns: local, version: 0, hydrated: false, dirty: false, syncState: "loading" });
    fetch(apiBase.replace(/\/+$/, "") + "/api/social-desk-layout", {
      credentials: "include", headers: { accept: "application/json" }, signal: controller.signal,
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Workspace could not be synchronized");
      const remote = normalizeColumns(data.columns);
      if (!remote || !Number.isSafeInteger(data.version) || data.version < 0) throw new Error("Workspace response was invalid");
      const shouldMigrateLocal = data.version === 0 && JSON.stringify(local) !== JSON.stringify(DEFAULT_COLUMNS);
      const columnsToUse = shouldMigrateLocal ? local : remote;
      setLayout({
        key: storageKey, columns: columnsToUse, baseColumns: remote, version: data.version,
        hydrated: true, dirty: shouldMigrateLocal, syncState: shouldMigrateLocal ? "saving" : "synced",
      });
    }).catch(() => {
      if (controller.signal.aborted) return;
      setLayout({ key: storageKey, columns: local, baseColumns: local, version: 0, hydrated: true, dirty: false, syncState: "offline" });
    });
    return () => controller.abort();
  }, [storageKey, apiBase, syncEnabled]);

  React.useEffect(() => {
    if (layout.key !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(layout.columns)); } catch { /* The server copy remains authoritative when browser storage is unavailable. */ }
  }, [storageKey, layout.key, layout.columns]);

  React.useEffect(() => {
    if (!syncEnabled || layout.key !== storageKey || !layout.hydrated || !layout.dirty) return;
    const controller = new AbortController();
    const snapshot = layout.columns.map(column => ({ ...column }));
    const snapshotJson = JSON.stringify(snapshot);
    const version = layout.version;
    const base = layout.baseColumns;
    const timer = window.setTimeout(async () => {
      setLayout(current => current.key === storageKey ? { ...current, syncState: "saving" } : current);
      try {
        const response = await fetch(apiBase.replace(/\/+$/, "") + "/api/social-desk-layout", {
          method: "PUT", credentials: "include", signal: controller.signal,
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ columns: snapshot, expectedVersion: version }),
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 409 && Number.isSafeInteger(data.version)) {
          const remote = normalizeColumns(data.columns);
          if (!remote) throw new Error("The latest workspace could not be reconciled");
          setLayout(current => {
            if (current.key !== storageKey) return current;
            const merged = mergeColumns(base, current.columns, remote);
            return { ...current, columns: merged, baseColumns: remote, version: data.version, dirty: true, syncState: "saving" };
          });
          return;
        }
        if (!response.ok || !Number.isSafeInteger(data.version)) throw new Error(data.error || "Workspace synchronization failed");
        setLayout(current => {
          if (current.key !== storageKey) return current;
          const unchanged = JSON.stringify(current.columns) === snapshotJson;
          return { ...current, baseColumns: snapshot, version: data.version, dirty: !unchanged, syncState: unchanged ? "synced" : "saving" };
        });
      } catch {
        if (controller.signal.aborted) return;
        setLayout(current => current.key === storageKey ? { ...current, dirty: false, syncState: "offline" } : current);
      }
    }, 500);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [syncEnabled, apiBase, storageKey, layout.key, layout.hydrated, layout.dirty, layout.columns, layout.version, layout.baseColumns]);

  const retrySync = () => setLayout(current => current.key === storageKey ? { ...current, dirty: true, syncState: "saving" } : current);
  const updateColumns = (update: (current: DeskColumn[]) => DeskColumn[]) => {
    setLayout(current => {
      if (current.key !== storageKey || !current.hydrated) return current;
      const next = update(current.columns).slice(0, MAX_COLUMNS);
      return { ...current, columns: next, dirty: syncEnabled, syncState: syncEnabled ? "saving" : "local" };
    });
  };
  const addableOptions = OPTIONS.filter(option => !columns.some(column => column.kind === option.kind));
  const selectedAddKind = addableOptions.some(option => option.kind === addKind) ? addKind : addableOptions[0]?.kind;
  const addColumn = () => {
    if (!layout.hydrated || columns.length >= MAX_COLUMNS || !selectedAddKind) return;
    updateColumns(current => [...current, { id: makeId(selectedAddKind), kind: selectedAddKind }]);
  };
  const removeColumn = (id: string) => updateColumns(current => current.filter(column => column.id !== id));
  const moveColumn = (id: string, delta: number) => updateColumns(current => {
    const from = current.findIndex(column => column.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= current.length) return current;
    const next = [...current];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  });
  const dropColumn = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    updateColumns(current => {
      const next = [...current];
      const from = next.findIndex(column => column.id === draggedId);
      const to = next.findIndex(column => column.id === targetId);
      if (from < 0 || to < 0) return current;
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
    setDraggedId("");
  };
  const resetLayout = () => updateColumns(() => DEFAULT_COLUMNS);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || !event.shiftKey || !layout.hydrated) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
      const key = event.key.toLowerCase();
      if (key === "a") { event.preventDefault(); addSelect.current?.focus(); return; }
      if (key === "r") { event.preventDefault(); onRefresh(); return; }
      const digitKey = event.code.startsWith("Digit") ? event.code.slice(5) : event.key;
      const index = Number(digitKey) - 1;
      if (Number.isInteger(index) && index >= 0 && index < columns.length) {
        event.preventDefault();
        const column = columns[index];
        const element = columnRefs.current[column.id];
        element?.focus();
        element?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [columns, onRefresh, layout.hydrated]);

  React.useEffect(() => {
    let refreshing = false;
    const refresh = () => {
      if (document.visibilityState !== "visible" || refreshing) return;
      refreshing = true;
      void onRefreshNotifications().finally(() => { refreshing = false; });
    };
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    refresh();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [onRefreshNotifications]);

  const savedPosts = Array.from(new Map(savedKeys.map(key => posts.find(post => post.id === key || post.url === key)).filter((post): post is SocialPost => !!post).map(post => [post.url, post])).values());
  const recentCreatorPosts = posts.filter(post => {
    const published = Date.parse(post.published);
    return Number.isFinite(published) && published <= Date.now() + 300000 && Date.now() - published < 86400000;
  });
  const creatorHighlights = Array.from(new Map(recentCreatorPosts.map(post => [post.authorUrl || post.author, post])).values()).slice(0, 12);
  const creatorSuggestions = Array.from(new Map(posts.map(post => [post.authorUrl || post.author, post])).values()).slice(0, 8);
  return <section className="social-desk" data-testid="social-desk" aria-label="Social Desk">
    <header className="social-desk-heading">
      <div><span className="eyebrow">YOUR LIVE CONTROL ROOM</span><h2>Social Desk</h2><p>Your conversations, creators, communities and discoveries — together.</p></div>
      <div className="social-desk-heading-actions"><button type="button" onClick={onRefresh}>↻ Refresh all</button><button type="button" onClick={resetLayout} disabled={!layout.hydrated}>Reset layout</button></div>
    </header>
    <section className="social-desk-discovery" aria-label="Community highlights and creators">
      <div className="social-desk-discovery-heading"><div><span className="eyebrow">YOUR PEOPLE</span><h3>Community highlights</h3><p>Fresh moments from creators you can catch up with.</p></div><button type="button" onClick={onCreatePost}>＋ Share a moment</button></div>
      <div className="social-desk-stories" aria-label="Recent community highlights">
        {creatorHighlights.length ? creatorHighlights.map(post => <button type="button" className="social-desk-story" key={post.authorUrl || post.author} onClick={() => onOpenPost(post)}>
          <span className="social-desk-story-ring">{post.authorImage ? <img src={post.authorImage} alt="" loading="lazy"/> : post.author.slice(0,1).toUpperCase()}</span>
          <b>{post.author || "Creator"}</b><small>{timeAgo(post.published)}</small>
        </button>) : <p className="social-desk-empty">New community highlights will appear here as creators post.</p>}
      </div>
      <div className="social-desk-creators-heading"><b>Creators to catch up with</b><span>From your recent timeline</span></div>
      <div className="social-desk-creators">
        {creatorSuggestions.map(post => <button type="button" className="social-desk-creator" key={post.authorUrl || post.author} onClick={() => onOpenCreator(post.authorUrl)}>
          {post.authorImage ? <img src={post.authorImage} alt="" loading="lazy"/> : <span>{post.author.slice(0,1).toUpperCase()}</span>}
          <b>{post.author || "Testagram creator"}</b><small>View profile</small>
        </button>)}
      </div>
    </section>
    <div className="social-desk-toolbar">
      <label><span>Add a column</span><select ref={addSelect} aria-label="Add a column" value={selectedAddKind || ""} disabled={addableOptions.length === 0} onChange={event => setAddKind(event.target.value as ColumnKind)}>{addableOptions.map(option => <option key={option.kind} value={option.kind}>{option.label}</option>)}</select></label>
      <button type="button" className="social-desk-add" onClick={addColumn} disabled={!layout.hydrated || columns.length >= MAX_COLUMNS || addableOptions.length === 0}>＋ Add column</button>
      <span className="social-desk-shortcuts">Shortcuts: Alt + Shift + A add · 1–8 focus · R refresh</span>
      <span className="social-desk-column-count">{columns.length}/{MAX_COLUMNS} columns</span>
      <span className="social-desk-sync-status" role="status" aria-live="polite">{layout.syncState === "loading" ? "Loading your workspace…" : layout.syncState === "saving" ? "Syncing workspace…" : layout.syncState === "synced" ? "Workspace synced" : layout.syncState === "offline" ? "Offline · changes saved on this device" : "Saved on this device"}</span>
      {syncEnabled && layout.syncState === "offline" && <button type="button" className="social-desk-sync-retry" onClick={retrySync}>Retry sync</button>}
    </div>
    <div className="social-desk-columns" data-testid="social-desk-columns">
      {columns.length === 0 && <p className="social-desk-empty" role="status">Your workspace is empty. Add a column to get started.</p>}
      {columns.map((column, index) => <section
        className={"social-desk-column" + (draggedId === column.id ? " is-dragging" : "")}
        key={column.id}
        data-column-kind={column.kind}
        data-column-id={column.id}
        tabIndex={-1}
        ref={element => { columnRefs.current[column.id] = element; }}
        onDragOver={event => event.preventDefault()}
        onDrop={() => dropColumn(column.id)}
      >
        <header className="social-desk-column-header" draggable onDragStart={() => setDraggedId(column.id)} onDragEnd={() => setDraggedId("")}>
          <div><small>{column.kind === "notifications" ? "LIVE · 30s updates" : "Column " + (index + 1)}</small><h3>{columnLabel(column.kind)}</h3></div>
          <div className="social-desk-column-actions">
            <button type="button" aria-label="Move left" onClick={() => moveColumn(column.id, -1)} disabled={!layout.hydrated || index === 0}>←</button>
            <button type="button" aria-label="Move right" onClick={() => moveColumn(column.id, 1)} disabled={!layout.hydrated || index === columns.length - 1}>→</button>
            <button type="button" aria-label={"Remove " + columnLabel(column.kind) + " column"} onClick={() => removeColumn(column.id)} disabled={!layout.hydrated}>×</button>
          </div>
        </header>
        <div className="social-desk-column-body">
          {column.kind === "home" && (entries.length ? entries.slice(0, 30).map(entry => <EntryButton key={entry.post.url} entry={entry} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} onLike={onLike} onReply={onReply} onRepost={onRepost} onShare={onShare} onOpenCreator={onOpenCreator} reactionState={reactionState} repostState={repostState} commentCounts={commentCounts} timeAgo={timeAgo}/>) : <p className="social-desk-empty">Your unified timeline will appear here.</p>)}
          {column.kind === "federation" && (federatedPosts.length ? federatedPosts.slice(0, 30).map(post => { const rankedEntry = entries.find(item => item.source === "federation" && item.post.url === post.url); return <EntryButton key={post.url} entry={{ source: "federation", post, feedReason: rankedEntry?.feedReason }} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} onLike={onLike} onReply={onReply} onRepost={onRepost} onShare={onShare} onOpenCreator={onOpenCreator} reactionState={reactionState} repostState={repostState} commentCounts={commentCounts} timeAgo={timeAgo}/>; }) : <p className="social-desk-empty">No federated posts are available in this view yet.</p>)}
          {column.kind === "notifications" && (notifications.length ? notifications.slice(0, 40).map(item => <button type="button" className={"social-desk-notification" + (item.read_at ? "" : " is-unread")} key={item.id} onClick={() => onOpenNotification(item)}><div className="social-desk-notification-actors">{renderActors(item)}</div><span><b>{item.display_name || "Testagram member"}</b><small>{item.kind.replaceAll("_", " ")}{Number(item.event_count || 1) > 1 ? " · " + item.event_count + " events" : ""}</small><time>{timeAgo(item.created_at)}</time></span></button>) : <p className="social-desk-empty">You're all caught up.</p>)}
          {column.kind === "trending" && (trends.length ? trends.slice(0, 40).map(item => <button type="button" className="social-desk-trend" key={item.tag} onClick={() => onOpenHashtag(item.tag)}><span><b>#{item.tag}</b><small>{item.emerging ? "Emerging topic" : item.rising ? "Rising conversation" : "Community topic"}</small></span><strong>{Number(item.count || 0).toLocaleString()}<small>posts</small></strong></button>) : <p className="social-desk-empty">Trending topics will appear as conversations grow.</p>)}
          {column.kind === "saved" && (savedPosts.length ? savedPosts.slice().reverse().slice(0, 40).map(post => <EntryButton key={post.url} entry={{ source: "blogger", post }} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} onLike={onLike} onReply={onReply} onRepost={onRepost} onShare={onShare} onOpenCreator={onOpenCreator} reactionState={reactionState} repostState={repostState} commentCounts={commentCounts} timeAgo={timeAgo}/>) : <p className="social-desk-empty">Bookmark posts to build your reading queue.</p>)}
          {column.kind === "saved-searches" && (savedSearches.length ? savedSearches.map(search => <button type="button" className="social-desk-feed" key={search.id} onClick={() => onOpenSavedSearch(search.query)}><span><b>{search.name}</b><small>{search.query}</small></span><strong>↗<small>Run search</small></strong></button>) : <p className="social-desk-empty">Save a search in Explore to pin it here.</p>)}
          {column.kind === "feeds" && (feeds.length ? feeds.map(feed => <button type="button" className="social-desk-feed" key={feed.id} onClick={() => onOpenFeed(feed.id)}><span><b>{feed.name}</b><small>{feed.description || "Community-curated timeline"}</small></span><strong>{Number(feed.followers || 0).toLocaleString()}<small>followers</small></strong></button>) : <p className="social-desk-empty">Create or follow a custom feed to pin it here.</p>)}
          {column.kind === "communities" && (communities.length ? communities.map(community => <button type="button" className="social-desk-feed" key={community.id} onClick={() => onOpenCommunity(community.id)}><span><b>{community.name || community.title || "Community"}</b><small>{community.description || "Topic-led discussion space"}</small></span><strong>{Number(community.members || community.member_count || community.members_count || 0).toLocaleString()}<small>members</small></strong></button>) : <p className="social-desk-empty">Communities you join or discover will appear here.</p>)}
          {column.kind === "questions" && (questions.length ? questions.slice(0, 40).map(question => <button type="button" className="social-desk-feed" key={question.id} onClick={() => onOpenQuestion(question)}><span><b>{question.title}</b><small>{question.display_name || "Community member"} · {String(question.topics || "").split(",").filter(Boolean).slice(0, 2).join(" · ") || "Question and answer"}</small></span><strong>Q<small>open</small></strong></button>) : <p className="social-desk-empty">Interesting community questions will appear here.</p>)}
        </div>
      </section>)}
    </div>
  </section>;
}
