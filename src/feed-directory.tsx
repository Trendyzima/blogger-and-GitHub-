import React from "react";
import "./feed-directory.css";

type Feed = {
  id: string;
  name: string;
  description?: string | null;
  owner_name?: string | null;
  owner_avatar_url?: string | null;
  visibility?: string;
  followers?: number;
  is_owner?: boolean | number;
  is_following?: boolean | number;
  rules?: { includeTopics?: string[]; includeKeywords?: string[]; mediaOnly?: boolean; sort?: string };
};

type Props = {
  feeds: Feed[];
  signedIn: boolean;
  busy: boolean;
  pinnedIds: string[];
  onOpen: (id: string) => void;
  onToggleFollow: (feed: Feed) => void;
  onTogglePin: (feed: Feed) => void;
  onEdit: (feed: Feed) => void;
  onDelete: (feed: Feed) => void;
  onSignIn: () => void;
};

type Filter = "all" | "popular" | "following" | "yours";

export function FeedDirectory({ feeds, signedIn, busy, pinnedIds, onOpen, onToggleFollow, onTogglePin, onEdit, onDelete, onSignIn }: Props) {
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");
  const publicFeeds = feeds.filter(feed => feed.visibility === "public" || !!feed.is_owner);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visible = publicFeeds.filter(feed => {
    if (filter === "popular" && Number(feed.followers || 0) < 1) return false;
    if (filter === "following" && !feed.is_following && !feed.is_owner) return false;
    if (filter === "yours" && !feed.is_owner) return false;
    if (!normalizedQuery) return true;
    const haystack = [feed.name, feed.description, feed.owner_name, ...(feed.rules?.includeTopics || []), ...(feed.rules?.includeKeywords || [])].join(" ").toLocaleLowerCase();
    return haystack.includes(normalizedQuery);
  }).sort((a, b) => filter === "popular"
    ? Number(b.followers || 0) - Number(a.followers || 0) || a.name.localeCompare(b.name)
    : Number(!!b.is_following) - Number(!!a.is_following) || Number(b.followers || 0) - Number(a.followers || 0));

  const filters: Array<{ id: Filter; label: string; count: number }> = [
    { id: "all", label: "All feeds", count: publicFeeds.length },
    { id: "popular", label: "Popular", count: publicFeeds.filter(feed => Number(feed.followers || 0) > 0).length },
    { id: "following", label: "Following", count: publicFeeds.filter(feed => !!feed.is_following && !feed.is_owner).length },
    { id: "yours", label: "Created by you", count: publicFeeds.filter(feed => !!feed.is_owner).length },
  ];

  return <section className="feed-directory" aria-labelledby="feed-directory-title">
    <header className="feed-directory-heading">
      <div className="feed-directory-heading-icon" aria-hidden="true">☷</div>
      <div><span className="feed-hub-kicker">COMMUNITY-CURATED TIMELINES</span><h3 id="feed-directory-title">Discover New Feeds</h3><p>Choose your own timeline. Feeds built by the community help you find content you love.</p></div>
    </header>
    <label className="feed-directory-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Search feeds" aria-label="Search feeds"/>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear feed search">×</button>}</label>
    <nav className="feed-directory-filters" aria-label="Filter feeds">{filters.map(item => <button type="button" key={item.id} className={filter === item.id ? "active" : ""} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}<span>{item.count}</span></button>)}</nav>
    <div className="feed-directory-results" aria-live="polite">
      {visible.length ? visible.map(feed => {
        const owner = feed.owner_name || "Testagram creator";
        const topics = [...(feed.rules?.includeTopics || []), ...(feed.rules?.includeKeywords || [])].slice(0, 4);
        const owned = !!feed.is_owner;
        const following = !!feed.is_following;
        const pinned = pinnedIds.includes(feed.id);
        return <article className="feed-directory-card" key={feed.id}>
          <button type="button" className="feed-directory-card-main" onClick={() => onOpen(feed.id)} aria-label={"Open " + feed.name + " feed"}>
            <span className="feed-directory-avatar">{feed.owner_avatar_url ? <img src={feed.owner_avatar_url} alt="" loading="lazy"/> : <b>{feed.name.trim().slice(0, 1).toLocaleUpperCase() || "✦"}</b>}</span>
            <span className="feed-directory-card-copy"><b className="feed-directory-name">{feed.name}</b><small className="feed-directory-creator">Feed by {owner}</small><span className="feed-directory-description">{feed.description || "A community-curated Testagram feed."}</span>{topics.length > 0 && <span className="feed-directory-topics">{topics.map(topic => <i key={topic}>#{topic}</i>)}</span>}</span>
          </button>
          <div className="feed-directory-card-footer"><b className="feed-directory-popularity">Followed by {Number(feed.followers || 0).toLocaleString()} users</b><div className="feed-directory-actions">
            <button type="button" onClick={() => onOpen(feed.id)}>Open feed</button>
            <button type="button" onClick={() => { if (!signedIn) { onSignIn(); return; } onTogglePin(feed); }} disabled={busy}>{pinned ? "Pinned" : "Pin to Home"}</button>
            {owned ? <><button type="button" onClick={() => onEdit(feed)} disabled={busy}>Edit</button><button type="button" className="feed-directory-danger" onClick={() => onDelete(feed)} disabled={busy}>Delete</button></> : <button type="button" onClick={() => { if (!signedIn) { onSignIn(); return; } onToggleFollow(feed); }} disabled={busy}>{following ? "Following" : "Follow"}</button>}
          </div></div>
        </article>;
      }) : <div className="feed-directory-empty"><span>⌕</span><b>{normalizedQuery ? "No feeds match your search" : filter === "following" ? "You aren't following any feeds yet" : filter === "yours" ? "You haven't created a feed yet" : "No public feeds yet"}</b><p>{normalizedQuery ? "Try another name, creator or topic." : "Community feeds will appear here as creators publish them."}</p>{normalizedQuery && <button type="button" onClick={() => setQuery("")}>Clear search</button>}</div>}
    </div>
  </section>;
}
