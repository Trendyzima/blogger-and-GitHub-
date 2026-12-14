import React from "react";
import "./social-desk.css";
import type { SocialPost } from "./blogger";
import type { CommunityFeedEntry, FederatedDiscoveryPost } from "./organic-feed";
import type { NotificationItem } from "./notification-center";

type ColumnKind = "home" | "federation" | "notifications" | "trending" | "saved" | "feeds" | "communities" | "questions";
type DeskColumn = { id: string; kind: ColumnKind };
type Trend = { tag: string; count?: number; rising?: boolean; emerging?: boolean; velocityPerHour?: number };
type Feed = { id: string; name: string; description?: string; followers?: number };
type Community = { id: string; name?: string; title?: string; description?: string; members?: number; member_count?: number; members_count?: number };
type Question = { id: string; title: string; body?: string; display_name?: string; created_at?: string; topics?: string };
type Props = {
  accountKey: string;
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
  onRefresh: () => void;
  renderActors: (notification: NotificationItem) => React.ReactNode;
  timeAgo: (value: string) => string;
};

const OPTIONS: Array<{ kind: ColumnKind; label: string; description: string }> = [
  { kind: "home", label: "For you", description: "Your unified Blogger and Fediverse timeline" },
  { kind: "federation", label: "Fediverse", description: "Federated public conversations" },
  { kind: "notifications", label: "Notifications", description: "Grouped account activity" },
  { kind: "trending", label: "Trending", description: "Topics gaining momentum" },
  { kind: "saved", label: "Saved posts", description: "Your bookmarked Blogger posts" },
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

function readColumns(key: string): DeskColumn[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    if (!Array.isArray(value)) return DEFAULT_COLUMNS;
    const valid = value.filter((item): item is DeskColumn =>
      item && typeof item.id === "string" && OPTIONS.some(option => option.kind === item.kind)
    ).slice(0, MAX_COLUMNS);
    return valid.length ? valid : DEFAULT_COLUMNS;
  } catch {
    return DEFAULT_COLUMNS;
  }
}
function makeId(kind: ColumnKind): string {
  return kind + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
}
function columnLabel(kind: ColumnKind): string {
  return OPTIONS.find(option => option.kind === kind)?.label || "Timeline";
}
function excerpt(value: string, limit = 150): string {
  const text = value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  return text.length > limit ? text.slice(0, limit - 1) + "…" : text;
}

function EntryButton({ entry, onOpenPost, onOpenFederated, timeAgo }: {
  entry: CommunityFeedEntry;
  onOpenPost: (post: SocialPost) => void;
  onOpenFederated: (url: string) => void;
  timeAgo: (value: string) => string;
}) {
  const post = entry.post;
  const image = entry.source === "blogger" ? entry.post.image : undefined;
  const description = entry.source === "blogger" ? excerpt(entry.post.html) : excerpt(entry.post.title);
  return <article className={"social-desk-entry " + (entry.source === "federation" ? "is-federated" : "is-blogger")}>
    <button type="button" className="social-desk-entry-open" onClick={() => entry.source === "blogger" ? onOpenPost(entry.post) : onOpenFederated(entry.post.url)}>
      <span className="social-desk-entry-meta"><b>{post.author}</b><time>{timeAgo(post.published)}</time><i>{entry.source === "blogger" ? "Blogger" : "Fediverse"}</i></span>
      <strong>{post.title || "Untitled post"}</strong>
      {description && <span className="social-desk-entry-excerpt">{description}</span>}
      {entry.source === "federation" && !!entry.post.attachments?.length && <span className="social-desk-entry-excerpt">{entry.post.attachments.length} federated media attachment{entry.post.attachments.length===1?"":"s"}</span>}
      {image && <img src={image} alt="" loading="lazy"/>}
      {!!post.labels?.length && <span className="social-desk-entry-tags">{post.labels.slice(0, 3).map(tag => <small key={tag}>#{tag}</small>)}</span>}
    </button>
  </article>;
}

export function SocialDesk({
  accountKey, entries, federatedPosts, notifications, trends, savedKeys, posts, feeds, communities, questions,
  onOpenCommunity, onOpenQuestion, onOpenPost, onOpenFederated, onOpenNotification, onOpenHashtag, onOpenFeed, onRefresh,
  renderActors, timeAgo,
}: Props) {
  const storageKey = "testagram:social-desk:v1:" + encodeURIComponent(accountKey || "anonymous");
  const [layout, setLayout] = React.useState<{ key: string; columns: DeskColumn[] }>(() => ({ key: storageKey, columns: readColumns(storageKey) }));
  const columns = layout.key === storageKey ? layout.columns : readColumns(storageKey);
  const [addKind, setAddKind] = React.useState<ColumnKind>("saved");
  const [draggedId, setDraggedId] = React.useState("");
  const addSelect = React.useRef<HTMLSelectElement | null>(null);
  const columnRefs = React.useRef<Record<string, HTMLElement | null>>({});

  React.useEffect(() => {
    if (layout.key !== storageKey) setLayout({ key: storageKey, columns: readColumns(storageKey) });
  }, [storageKey, layout.key]);
  React.useEffect(() => {
    if (layout.key !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(layout.columns)); } catch { /* Layout remains usable for this session. */ }
  }, [storageKey, layout]);

  const updateColumns = (update: (current: DeskColumn[]) => DeskColumn[]) => {
    setLayout(current => {
      const currentColumns = current.key === storageKey ? current.columns : readColumns(storageKey);
      return { key: storageKey, columns: update(currentColumns).slice(0, MAX_COLUMNS) };
    });
  };
  const selectedAddKind = addableOptions.some(option => option.kind === addKind) ? addKind : addableOptions[0]?.kind;
  const addColumn = () => {
    if (columns.length >= MAX_COLUMNS || !selectedAddKind) return;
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
  const resetLayout = () => setLayout({ key: storageKey, columns: DEFAULT_COLUMNS });

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || !event.shiftKey) return;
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
  }, [columns, onRefresh]);

  const savedPosts = Array.from(new Map(savedKeys.map(key => posts.find(post => post.id === key || post.url === key)).filter((post): post is SocialPost => !!post).map(post => [post.url, post])).values());
  const addableOptions = OPTIONS.filter(option => !columns.some(column => column.kind === option.kind));
  return <section className="social-desk" data-testid="social-desk" aria-label="Social Desk">
    <header className="social-desk-heading">
      <div><span className="eyebrow">YOUR LIVE CONTROL ROOM</span><h2>Social Desk</h2><p>Keep your timelines, notifications, discovery and saved posts visible together.</p></div>
      <div className="social-desk-heading-actions"><button type="button" onClick={onRefresh}>↻ Refresh all</button><button type="button" onClick={resetLayout}>Reset layout</button></div>
    </header>
    <div className="social-desk-toolbar">
      <label><span>Add a column</span><select ref={addSelect} aria-label="Add a column" value={selectedAddKind || ""} disabled={addableOptions.length === 0} onChange={event => setAddKind(event.target.value as ColumnKind)}>{addableOptions.map(option => <option key={option.kind} value={option.kind}>{option.label}</option>)}</select></label>
      <button type="button" className="social-desk-add" onClick={addColumn} disabled={columns.length >= MAX_COLUMNS || addableOptions.length === 0}>＋ Add column</button>
      <span className="social-desk-shortcuts">Shortcuts: Alt + Shift + A add · 1–8 focus · R refresh</span>
      <span className="social-desk-column-count">{columns.length}/{MAX_COLUMNS} columns</span>
    </div>
    <div className="social-desk-columns" data-testid="social-desk-columns">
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
          <div><small>Column {index + 1}</small><h3>{columnLabel(column.kind)}</h3></div>
          <div className="social-desk-column-actions">
            <button type="button" aria-label="Move left" onClick={() => moveColumn(column.id, -1)} disabled={index === 0}>←</button>
            <button type="button" aria-label="Move right" onClick={() => moveColumn(column.id, 1)} disabled={index === columns.length - 1}>→</button>
            <button type="button" aria-label={"Remove " + columnLabel(column.kind) + " column"} onClick={() => removeColumn(column.id)}>×</button>
          </div>
        </header>
        <div className="social-desk-column-body">
          {column.kind === "home" && (entries.length ? entries.slice(0, 30).map(entry => <EntryButton key={entry.post.url} entry={entry} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} timeAgo={timeAgo}/>) : <p className="social-desk-empty">Your unified timeline will appear here.</p>)}
          {column.kind === "federation" && (federatedPosts.length ? federatedPosts.slice(0, 30).map(post => <EntryButton key={post.url} entry={{ source: "federation", post }} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} timeAgo={timeAgo}/>) : <p className="social-desk-empty">No federated posts are available in this view yet.</p>)}
          {column.kind === "notifications" && (notifications.length ? notifications.slice(0, 40).map(item => <button type="button" className={"social-desk-notification" + (item.read_at ? "" : " is-unread")} key={item.id} onClick={() => onOpenNotification(item)}><div className="social-desk-notification-actors">{renderActors(item)}</div><span><b>{item.display_name || "Testagram member"}</b><small>{item.kind.replaceAll("_", " ")}{Number(item.event_count || 1) > 1 ? " · " + item.event_count + " events" : ""}</small><time>{timeAgo(item.created_at)}</time></span></button>) : <p className="social-desk-empty">You're all caught up.</p>)}
          {column.kind === "trending" && (trends.length ? trends.slice(0, 40).map(item => <button type="button" className="social-desk-trend" key={item.tag} onClick={() => onOpenHashtag(item.tag)}><span><b>#{item.tag}</b><small>{item.emerging ? "Emerging topic" : item.rising ? "Rising conversation" : "Community topic"}</small></span><strong>{Number(item.count || 0).toLocaleString()}<small>posts</small></strong></button>) : <p className="social-desk-empty">Trending topics will appear as conversations grow.</p>)}
          {column.kind === "saved" && (savedPosts.length ? savedPosts.slice().reverse().slice(0, 40).map(post => <EntryButton key={post.url} entry={{ source: "blogger", post }} onOpenPost={onOpenPost} onOpenFederated={onOpenFederated} timeAgo={timeAgo}/>) : <p className="social-desk-empty">Bookmark posts to build your reading queue.</p>)}
          {column.kind === "feeds" && (feeds.length ? feeds.map(feed => <button type="button" className="social-desk-feed" key={feed.id} onClick={() => onOpenFeed(feed.id)}><span><b>{feed.name}</b><small>{feed.description || "Community-curated timeline"}</small></span><strong>{Number(feed.followers || 0).toLocaleString()}<small>followers</small></strong></button>) : <p className="social-desk-empty">Create or follow a custom feed to pin it here.</p>)}
          {column.kind === "communities" && (communities.length ? communities.map(community => <button type="button" className="social-desk-feed" key={community.id} onClick={() => onOpenCommunity(community.id)}><span><b>{community.name || community.title || "Community"}</b><small>{community.description || "Topic-led discussion space"}</small></span><strong>{Number(community.members || community.member_count || community.members_count || 0).toLocaleString()}<small>members</small></strong></button>) : <p className="social-desk-empty">Communities you join or discover will appear here.</p>)}
          {column.kind === "questions" && (questions.length ? questions.slice(0, 40).map(question => <button type="button" className="social-desk-feed" key={question.id} onClick={() => onOpenQuestion(question)}><span><b>{question.title}</b><small>{question.display_name || "Community member"} · {String(question.topics || "").split(",").filter(Boolean).slice(0, 2).join(" · ") || "Question and answer"}</small></span><strong>Q<small>open</small></strong></button>) : <p className="social-desk-empty">Interesting community questions will appear here.</p>)}
        </div>
      </section>)}
    </div>
  </section>;
}
