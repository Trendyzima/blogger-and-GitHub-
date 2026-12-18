import React from "react";
import "./notification-center.css";

export type NotificationItem = {
  id: string;
  kind: string;
  entity_key: string | null;
  actor_id?: string | null;
  target_key?: string | null;
  actor_avatars?: string;
  created_at: string;
  display_name: string | null;
  avatar_url: string | null;
  read_at: string | null;
  event_count?: number;
  aggregated?: number;
};

type Props = {
  apiBase: string;
  notifications: NotificationItem[];
  accountKey: string;
  unreadCount: number;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  renderActors: (notification: NotificationItem) => React.ReactNode;
  timeAgo: (value: string) => string;
};

const categoryOf = (kind: string): "social" | "content" | "commerce" | "other" => {
  if (kind.startsWith("market_") || kind.startsWith("seller_verification_")) return "commerce";
  if (["follow", "follow_request", "follow_accepted", "like", "repost", "comment", "mention", "message"].includes(kind)) return "social";
  if (["answer", "answer_accepted", "page_follow", "community_join", "community_post", "page_post"].includes(kind)) return "content";
  return "other";
};

const descriptionOf = (notification: NotificationItem): string => {
  const kind = notification.kind;
  if (kind === "blogger_onboarding") return "needs your Blogger connection. Connect the Google account that owns your blogs.";
  if (kind === "blogger_setup_required") return "has Blogger access, but no writable blog was found. Create a blog or open Blogger to finish setup.";
  if (kind === "follow") return "followed your account";
  if (kind === "follow_request") return "requested to follow you";
  if (kind === "follow_accepted") return "accepted your follow request";
  if (kind === "mention") return "mentioned you in a post";
  if (kind === "message") return "sent you a message";
  if (kind === "like") return Number(notification.event_count || 1) > 1 ? `and ${Number(notification.event_count) - 1} other people liked your post` : "liked your post";
  if (kind === "repost") return "reposted your post";
  if (kind === "comment") return "commented on your post";
  if (kind === "answer") return "answered a question you follow";
  if (kind === "answer_accepted") return "your answer was accepted";
  if (kind === "page_follow") return "followed your Page";
  if (kind === "community_join") return "joined your community";
  if (kind === "community_post") return "published in a community you joined";
  if (kind === "page_post") return "published a new Page update";
  if (kind === "market_order") return "placed a marketplace order";
  if (kind === "market_order_update") return "updated your order";
  if (kind === "market_delivery_update") return "updated delivery tracking";
  if (kind === "market_payment_paid") return "your M-Pesa payment was confirmed";
  if (kind.startsWith("seller_verification_")) return `seller verification was ${kind.split("_").pop()}`;
  if (kind.startsWith("market_refund_")) return `refund status: ${kind.split("_").pop()}`;
  return "interacted with you";
};

export function NotificationCenter({ apiBase, notifications, accountKey, unreadCount, onMarkAllRead, onMarkRead, renderActors, timeAgo }: Props) {
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<"all" | "unread" | "social" | "content" | "commerce">("all");
  const [sort, setSort] = React.useState<"newest" | "oldest">("newest");
  React.useEffect(() => { setQuery(""); setFilter("all"); setSort("newest"); }, [accountKey]);
  const visible = notifications.filter(item => {
    const term = query.trim().toLowerCase();
    const matchesText = !term || [item.display_name || "", item.kind, item.entity_key || "", item.target_key || ""].some(value => value.toLowerCase().includes(term));
    const category = categoryOf(item.kind);
    return matchesText && (filter === "all" || (filter === "unread" && !item.read_at) || filter === category);
  }).sort((a, b) => sort === "oldest" ? (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0) : (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));

  return <section className="directory-panel"><div className="stories-heading"><div><b>Notifications</b><small>{unreadCount} unread · updates automatically</small></div>{unreadCount > 0 && <button className="settings-action" onClick={onMarkAllRead}>Mark all read</button>}</div>
    <div className="notification-discovery-tools"><label><span>Search notifications</span><input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder="Find a person or activity…" aria-label="Search notifications" /></label><label><span>Filter activity</span><select value={filter} onChange={event => setFilter(event.currentTarget.value as typeof filter)} aria-label="Filter notifications"><option value="all">All activity</option><option value="unread">Unread only</option><option value="social">Social interactions</option><option value="content">Content & communities</option><option value="commerce">Marketplace & orders</option></select></label><label><span>Sort by time</span><select value={sort} onChange={event => setSort(event.currentTarget.value as typeof sort)} aria-label="Sort notifications"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label><small>{visible.length} of {notifications.length} notifications</small></div>
    {visible.length ? visible.map(notification => {
      const category = categoryOf(notification.kind);
      return <article className={"notification-row" + (notification.read_at ? "" : " notification-unread")} key={notification.id}><span className="notification-avatar">{renderActors(notification)}</span><div><b>{notification.kind.startsWith("blogger_") ? "Testagram" : notification.display_name || "A Testagram member"}</b> {descriptionOf(notification)}<small><span className={"notification-category notification-category-" + category}>{category}</span> · {timeAgo(notification.created_at)}{Number(notification.event_count || 1) > 1 && notification.kind !== "like" ? ` · ${notification.event_count} events` : ""}</small>{notification.kind === "blogger_onboarding" && <a className="settings-action" href={apiBase + "/auth/blogger/start"} onClick={() => onMarkRead(notification.id)}>Connect Blogger</a>}{notification.kind === "blogger_setup_required" && <a className="settings-action" href="https://www.blogger.com/" target="_blank" rel="noopener noreferrer" onClick={() => onMarkRead(notification.id)}>Create or open Blogger</a>}</div>{!notification.read_at && <button className="notification-mark-read" onClick={() => onMarkRead(notification.id)} aria-label="Mark notification as read">Mark read</button>}</article>;
    }) : notifications.length ? <div className="notification-empty-filter"><b>No matching notifications</b><p>Try another search or activity filter.</p><button type="button" onClick={() => { setQuery(""); setFilter("all"); setSort("newest"); }}>Clear filters</button></div> : <p className="panel-empty">No notifications yet. Follows, likes, comments, reposts, messages, answers and marketplace activity will appear here.</p>}
  </section>;
}
