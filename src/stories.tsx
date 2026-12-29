import React from "react";
import "./stories.css";

type Story = {
  id: string; user_id: string; body: string; audience: "public" | "followers";
  created_at: string; expires_at: string; display_name: string; avatar_url?: string | null;
  handle?: string; media_asset_id?: string | null; media_url?: string | null; mime_type?: string | null; alt_text?: string | null; width?: number | null; height?: number | null; duration_seconds?: number | null; viewer_count: number; reaction_count: number; viewed: number;
  my_reaction?: string | null; archived_at?: string | null;
};
type MediaAsset = { id: string; filename: string; mime_type: string; width?: number | null; height?: number | null; duration_seconds?: number | null };
type StoryViewer = { id: string; display_name: string; avatar_url?: string | null; handle?: string; viewed_at: string };
type StoryReply = { id: string; story_id: string; user_id: string; body: string; created_at: string; display_name: string; avatar_url?: string | null; handle?: string };
type Props = { apiBase: string; signedIn: boolean; accountKey: string; privateProfile?: boolean; onSignIn: () => void };

async function request<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(base + path, {
    ...init, credentials: "include", cache: "no-store",
    headers: { "content-type": "application/json", ...(init?.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Stories are temporarily unavailable.");
  return data as T;
}
function timeLeft(value: string) {
  const remaining = Math.max(0, Date.parse(value) - Date.now());
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.max(1, Math.floor((remaining % 3600000) / 60000));
  return hours ? hours + "h left" : minutes + "m left";
}

export function StoriesPanel({ apiBase, signedIn, accountKey, privateProfile = false, onSignIn }: Props) {
  const [stories, setStories] = React.useState<Story[]>([]);
  const [body, setBody] = React.useState("");
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [mediaAssets, setMediaAssets] = React.useState<MediaAsset[]>([]);
  const [selectedMediaId, setSelectedMediaId] = React.useState("");
  const [audience, setAudience] = React.useState<"public" | "followers">(privateProfile ? "followers" : "public");
  const [active, setActive] = React.useState<Story | null>(null);
  const [replies, setReplies] = React.useState<StoryReply[]>([]);
  const [replyDraft, setReplyDraft] = React.useState("");
  const [replyCursor, setReplyCursor] = React.useState("");
  const [replyHasMore, setReplyHasMore] = React.useState(false);
  const [replyLoading, setReplyLoading] = React.useState(false);
  const [replyBusy, setReplyBusy] = React.useState(false);
  const [replyError, setReplyError] = React.useState("");
  const replyGeneration = React.useRef(0);
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiveAvailable, setArchiveAvailable] = React.useState(false);
  const [archiveStories, setArchiveStories] = React.useState<Story[]>([]);
  const [archiveCursor, setArchiveCursor] = React.useState("");
  const [archiveHasMore, setArchiveHasMore] = React.useState(false);
  const [archiveLoading, setArchiveLoading] = React.useState(false);
  const [archiveError, setArchiveError] = React.useState("");
  const [viewerStory, setViewerStory] = React.useState<Story | null>(null);
  const [viewers, setViewers] = React.useState<StoryViewer[]>([]);
  const [viewersCursor, setViewersCursor] = React.useState("");
  const [viewersHasMore, setViewersHasMore] = React.useState(false);
  const [viewersLoading, setViewersLoading] = React.useState(false);
  const [viewersError, setViewersError] = React.useState("");
  const viewerGeneration = React.useRef(0);
  const loadReplies = async (story: Story, reset = true) => {
    if (replyLoading && !reset) return;
    const generation = ++replyGeneration.current;
    const cursor = reset ? "" : replyCursor;
    const query = new URLSearchParams({ storyId: story.id, limit: "30" });
    if (cursor) query.set("before", cursor);
    setReplyLoading(true); setReplyError("");
    if (reset) { setReplies([]); setReplyCursor(""); setReplyHasMore(false); }
    try {
      const data = await request<{ replies?: StoryReply[]; next_cursor?: string; has_more?: boolean }>(
        apiBase, "/api/stories/replies?" + query.toString()
      );
      if (generation !== replyGeneration.current) return;
      const page = Array.isArray(data.replies) ? data.replies : [];
      setReplies(current => reset ? page : [...current, ...page.filter(item => !current.some(existing => existing.id === item.id))]);
      setReplyCursor(data.next_cursor || "");
      setReplyHasMore(data.has_more === true && !!data.next_cursor && data.next_cursor !== cursor);
    } catch (cause) {
      if (generation === replyGeneration.current) setReplyError(cause instanceof Error ? cause.message : "Could not load Story replies.");
    } finally {
      if (generation === replyGeneration.current) setReplyLoading(false);
    }
  };
  const sendReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !signedIn) { onSignIn(); return; }
    const body = replyDraft.trim();
    if (!body || body.length > 1000 || replyBusy) return;
    setReplyBusy(true); setReplyError("");
    try {
      const data = await request<{ reply: StoryReply }>(apiBase, "/api/stories/replies", {
        method: "POST", body: JSON.stringify({ storyId: active.id, body })
      });
      if (data.reply) setReplies(current => [data.reply, ...current.filter(item => item.id !== data.reply.id)]);
      setReplyDraft("");
    } catch (cause) {
      setReplyError(cause instanceof Error ? cause.message : "Could not send Story reply.");
    } finally { setReplyBusy(false); }
  };
  const removeReply = async (reply: StoryReply) => {
    if (!active || (!signedIn || (reply.user_id !== accountKey && active.user_id !== accountKey))) return;
    try {
      await request(apiBase, "/api/stories/replies/" + encodeURIComponent(reply.id), { method: "DELETE" });
      setReplies(current => current.filter(item => item.id !== reply.id));
    } catch (cause) {
      setReplyError(cause instanceof Error ? cause.message : "Could not remove Story reply.");
    }
  };
  React.useEffect(() => {
    if (!active || Date.parse(active.expires_at) <= Date.now()) {
      replyGeneration.current++;
      setReplies([]); setReplyCursor(""); setReplyHasMore(false); setReplyError(""); setReplyLoading(false);
      return;
    }
    void loadReplies(active, true);
  }, [active?.id, apiBase, accountKey]);
  const load = React.useCallback(async (signal?: AbortSignal) => {
    if (!apiBase) { setLoading(false); return; }
    try {
      const data = await request<{ stories?: Story[] }>(apiBase, "/api/stories?limit=80", { signal });
      if (!signal?.aborted) { setStories(Array.isArray(data.stories) ? data.stories : []); setError(""); }
    } catch (cause) {
      if (!signal?.aborted) {
        const message = cause instanceof Error ? cause.message : "";
        setError(/internal server error|\\b5\\d\\d\\b|failed to fetch|networkerror/i.test(message) ? "Stories are taking a break. Your home feed is still available." : (message || "Stories are temporarily unavailable."));
      }
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [apiBase, accountKey]);
  React.useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setStories([]); setActive(null);
    void load(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, accountKey]);
  React.useEffect(() => {
    if (!signedIn || !apiBase) { setMediaAssets([]); setSelectedMediaId(""); return; }
    let active = true;
    void request<{ media?: MediaAsset[] }>(apiBase, "/api/media")
      .then(data => { if (active) setMediaAssets((data.media || []).filter(item =>
        item && typeof item.id === "string" &&
        (/^image\/(jpeg|png|gif|webp|avif)$/i.test(item.mime_type) || /^video\//i.test(item.mime_type))
      )); })
      .catch(() => { if (active) setMediaAssets([]); });
    return () => { active = false; };
  }, [apiBase, signedIn, accountKey]);
  React.useEffect(() => {
    setArchiveAvailable(false);
    setArchiveOpen(false);
    setArchiveStories([]);
    if (!signedIn || !apiBase) return;
    let active = true;
    void request<{ stories?: Story[] }>(apiBase, "/api/stories/archive?limit=1")
      .then(() => { if (active) setArchiveAvailable(true); })
      .catch(() => { if (active) setArchiveAvailable(false); });
    return () => { active = false; };
  }, [apiBase, signedIn, accountKey]);
  React.useEffect(() => {
    if (privateProfile) {
      setAudience("followers");
      setSelectedMediaId("");
    }
  }, [privateProfile]);
  const groups = React.useMemo(() => {
    const map = new Map<string, Story[]>();
    for (const story of stories) {
      const list = map.get(story.user_id) || [];
      list.push(story); map.set(story.user_id, list);
    }
    return Array.from(map.entries()).map(([userId, items]) => ({ userId, items, latest: items[0] }));
  }, [stories]);
  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!signedIn) { onSignIn(); return; }
    if ((!body.trim() && !selectedMediaId) || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await request<{ story: Story }>(apiBase, "/api/stories", {
        method: "POST", body: JSON.stringify({ body: body.trim(), audience, ...(selectedMediaId ? { mediaAssetId: selectedMediaId } : {}) })
      });
      setStories(current => [data.story, ...current]);
      setBody(""); setSelectedMediaId(""); setNotice("Your Story is live for 24 hours.");
    } catch (cause) { const message = cause instanceof Error ? cause.message : ""; setError(/internal server error|\\b5\\d\\d\\b|failed to fetch|networkerror/i.test(message) ? "We couldn’t publish that Story just now. Please try again." : (message || "Could not publish Story.")); }
    finally { setBusy(false); }
  };
  const open = async (story: Story) => {
    setActive(story);
    if (signedIn && story.user_id !== accountKey && !story.viewed) {
      try {
        await request(apiBase, "/api/stories/view", { method: "POST", body: JSON.stringify({ storyId: story.id }) });
        setStories(current => current.map(item => item.id === story.id ? { ...item, viewed: 1, viewer_count: item.viewer_count + 1 } : item));
      } catch { /* A view receipt must never prevent reading an otherwise visible Story. */ }
    }
  };
  const reactTo = async (story: Story, reaction: "heart" | "clap" | "laugh" | "fire") => {
    if (!signedIn) { onSignIn(); return; }
    const removing = story.my_reaction === reaction;
    const nextReaction = removing ? null : reaction;
    try {
      await request(apiBase, "/api/stories/reaction", {
        method: removing ? "DELETE" : "POST",
        body: JSON.stringify(removing ? { storyId: story.id } : { storyId: story.id, reaction })
      });
      const update = (item: Story): Story => ({
        ...item,
        my_reaction: nextReaction,
        reaction_count: Math.max(0, item.reaction_count + (removing ? (item.my_reaction === reaction ? -1 : 0) : item.my_reaction ? 0 : 1))
      });
      setStories(current => current.map(item => item.id === story.id ? update(item) : item));
      setActive(current => current?.id === story.id ? update(current) : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not change Story reaction."); }
  };
  const loadViewers = async (story: Story, reset = true) => {
    if (!signedIn || story.user_id !== accountKey || viewersLoading) return;
    const generation = ++viewerGeneration.current;
    const cursor = reset ? "" : viewersCursor;
    const query = new URLSearchParams({ limit: "50" });
    if (cursor) query.set("before", cursor);
    setViewerStory(story);
    setViewersError("");
    setViewersLoading(true);
    if (reset) { setViewers([]); setViewersCursor(""); setViewersHasMore(false); }
    try {
      const data = await request<{ viewers?: StoryViewer[]; next_cursor?: string; has_more?: boolean }>(
        apiBase,
        "/api/stories/" + encodeURIComponent(story.id) + "/viewers?" + query.toString()
      );
      if (generation !== viewerGeneration.current) return;
      const page = Array.isArray(data.viewers) ? data.viewers : [];
      setViewers(current => reset ? page : [...current, ...page.filter(item => !current.some(existing => existing.id === item.id))]);
      setViewersCursor(data.next_cursor || "");
      setViewersHasMore(data.has_more === true && !!data.next_cursor && data.next_cursor !== cursor);
    } catch (cause) {
      if (generation === viewerGeneration.current) setViewersError(cause instanceof Error ? cause.message : "Could not load Story viewers.");
    } finally {
      if (generation === viewerGeneration.current) setViewersLoading(false);
    }
  };
  const closeViewers = () => {
    viewerGeneration.current++;
    setViewerStory(null);
    setViewers([]);
    setViewersCursor("");
    setViewersHasMore(false);
    setViewersError("");
    setViewersLoading(false);
  };
  const loadArchive = async (reset = true) => {
    if (!signedIn || archiveLoading) return;
    setArchiveLoading(true); setArchiveError("");
    const cursor = reset ? "" : archiveCursor;
    const query = new URLSearchParams({ limit: "50" });
    if (cursor) query.set("before", cursor);
    try {
      const data = await request<{ stories?: Story[]; next_cursor?: string; has_more?: boolean }>(
        apiBase, "/api/stories/archive?" + query.toString()
      );
      setArchiveAvailable(true);
      const page = Array.isArray(data.stories) ? data.stories : [];
      setArchiveStories(current => reset ? page : [...current, ...page.filter(item => !current.some(existing => existing.id === item.id))]);
      setArchiveCursor(data.next_cursor || "");
      setArchiveHasMore(data.has_more === true && !!data.next_cursor && data.next_cursor !== cursor);
    } catch (cause) {
      setArchiveError(cause instanceof Error ? cause.message : "Could not load your Story archive.");
    } finally { setArchiveLoading(false); }
  };
  const archive = async (story: Story) => {
    if (!signedIn) { onSignIn(); return; }
    try {
      await request(apiBase, "/api/stories/archive", { method: "POST", body: JSON.stringify({ storyId: story.id }) });
      setArchiveStories(current => current.some(item => item.id === story.id) ? current : [{ ...story, archived_at: new Date().toISOString() }, ...current]);
      setNotice("Story saved to your private archive.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not archive Story."); }
  };
  const unarchive = async (story: Story) => {
    try {
      await request(apiBase, "/api/stories/archive", { method: "DELETE", body: JSON.stringify({ storyId: story.id }) });
      setArchiveStories(current => current.filter(item => item.id !== story.id));
    } catch (cause) { setArchiveError(cause instanceof Error ? cause.message : "Could not remove Story from archive."); }
  };
  const remove = async (story: Story) => {
    if (!window.confirm("Delete this Story?")) return;
    try {
      await request(apiBase, "/api/stories/" + encodeURIComponent(story.id), { method: "DELETE" });
      setStories(current => current.filter(item => item.id !== story.id));
      setActive(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete Story."); }
  };
  const activeGroup = active ? groups.find(group => group.userId === active.user_id) : undefined;
  const activeIndex = activeGroup && active ? activeGroup.items.findIndex(item => item.id === active.id) : -1;
  const moveStory = (offset: number) => {
    if (!activeGroup || activeIndex < 0) return;
    const next = activeGroup.items[activeIndex + offset];
    if (next) void open(next);
  };
  return <section className="stories-panel" aria-label="Stories">
    <div className="stories-heading">
      <div><b>Stories</b><span>Quick moments from your community</span></div>
      <div className="blueski-story-heading-actions">
        {signedIn && <button type="button" className="blueski-story-add" aria-expanded={composerOpen} onClick={() => setComposerOpen(value => !value)}>{composerOpen ? "Close" : "＋ Add story"}</button>}
        {signedIn && archiveAvailable && <button type="button" onClick={() => { setArchiveOpen(true); void loadArchive(true); }}>Archive</button>}
      </div>
    </div>
    {composerOpen && signedIn && <form className="blueski-story-composer" onSubmit={publish}>
      <label htmlFor="blueski-story-body">A moment worth sharing</label>
      <textarea id="blueski-story-body" value={body} onChange={event => setBody(event.currentTarget.value)} maxLength={2000} rows={2} placeholder="What's happening right now?" autoFocus />
      <div className="blueski-story-compose-footer">
        <select aria-label="Story audience" value={audience} disabled={privateProfile} onChange={event => { const next = event.currentTarget.value as "public" | "followers"; setAudience(next); if (next === "followers") setSelectedMediaId(""); }}>
          <option value="public">Everyone</option><option value="followers">Followers only</option>
        </select>
        <select aria-label="Attach verified Blogger media" value={selectedMediaId} disabled={audience === "followers" || privateProfile || mediaAssets.length === 0} onChange={event => setSelectedMediaId(event.currentTarget.value)}>
          <option value="">No media attachment</option>
          {mediaAssets.map(asset => <option key={asset.id} value={asset.id}>{asset.mime_type.startsWith("video/") ? "Video" : "Photo"} · {asset.filename || asset.id}</option>)}
        </select>
        <small>{body.length}/2,000 · 24 hours</small>
        <button type="submit" disabled={busy || (!body.trim() && !selectedMediaId)}>{busy ? "Publishing…" : "Share Story"}</button>
      </div>
      {(audience === "followers" || privateProfile) && <small className="blueski-story-media-note">{privateProfile ? "Private profiles cannot attach publicly reachable Blogger media to Stories." : "Followers-only Stories are text-only. Public Blogger media cannot be made private."}</small>}
    </form>}
    {!signedIn && <button className="blueski-story-signin" onClick={onSignIn}>Sign in to share your Story</button>}
    {error && <div className="blueski-story-status" role="status"><span>{error}</span><button type="button" onClick={() => { setLoading(true); void load(); }}>Try again</button></div>}
    {notice && <p className="blueski-story-notice" role="status">{notice}</p>}
    <div className="blueski-story-list">
      {signedIn && <button type="button" className="blueski-story-person blueski-story-own" onClick={() => groups.some(group => group.userId === accountKey) ? void open(groups.find(group => group.userId === accountKey)!.latest) : setComposerOpen(true)} aria-label={groups.some(group => group.userId === accountKey) ? "Open your Story" : "Add your first Story"}>
        <span className="blueski-story-avatar">{groups.some(group => group.userId === accountKey) && groups.find(group => group.userId === accountKey)!.latest.avatar_url ? <img src={groups.find(group => group.userId === accountKey)!.latest.avatar_url!} alt="" loading="lazy"/> : <span aria-hidden="true">＋</span>}</span>
        <b>Your story</b><small>{groups.some(group => group.userId === accountKey) ? "View yours" : "Add a moment"}</small>
      </button>}
      {groups.filter(group => group.userId !== accountKey).map(group => <button type="button" className={"blueski-story-person" + (group.latest.viewed ? " viewed" : "")} key={group.userId} onClick={() => void open(group.latest)}>
        <span className="blueski-story-avatar">{group.latest.avatar_url ? <img src={group.latest.avatar_url} alt="" loading="lazy" /> : group.latest.display_name.slice(0,1).toUpperCase()}</span>
        <b>{group.latest.display_name}</b>
        <small>{group.items.length} {group.items.length === 1 ? "moment" : "moments"}</small>
      </button>)}
      {!groups.length && !loading && !error && <p className="blueski-story-empty">No new moments yet. Start with a quick Story or keep scrolling.</p>}
      {loading && <p className="blueski-story-empty">Finding fresh Stories…</p>}
    </div>
    {active && <div className="blueski-story-overlay" role="dialog" aria-modal="true" aria-label="Story viewer" onMouseDown={event => { if (event.target === event.currentTarget) setActive(null); }}>
      <article className="blueski-story-viewer">
        <div className="blueski-story-progress"><span /></div>
        <header><span className="blueski-story-avatar">{active.avatar_url ? <img src={active.avatar_url} alt="" /> : active.display_name.slice(0,1).toUpperCase()}</span><div><b>{active.display_name}</b><small>{timeLeft(active.expires_at)} · {active.audience === "public" ? "Public" : "Followers"}</small></div><button type="button" aria-label="Close Story" onClick={() => setActive(null)}>×</button></header>
        {active.media_url && active.mime_type?.startsWith("image/") && <div className="blueski-story-media"><img src={active.media_url} alt={active.alt_text || "Story media"} /></div>}
        {active.media_url && active.mime_type === "video/x-blogger-embed" && <div className="blueski-story-media"><iframe src={active.media_url} title="Blogger Story video" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>}
        {active.media_url && active.mime_type?.startsWith("video/") && active.mime_type !== "video/x-blogger-embed" && <div className="blueski-story-media"><video src={active.media_url} controls playsInline preload="metadata" /></div>}
        {active.body && <div className="blueski-story-copy">{active.body}</div>}
        <div className="blueski-story-navigation"><button type="button" disabled={!activeGroup || activeIndex <= 0} onClick={() => moveStory(-1)}>Newer</button><span>{activeGroup && activeIndex >= 0 ? `${activeIndex + 1} of ${activeGroup.items.length}` : "Story"}</span><button type="button" disabled={!activeGroup || activeIndex >= activeGroup.items.length - 1} onClick={() => moveStory(1)}>Older</button></div>
        <footer>
          {active.user_id === accountKey ? <><span>{active.viewer_count} views · {active.reaction_count} reactions</span>{archiveAvailable && (archiveStories.some(item => item.id === active.id) ? <button type="button" onClick={() => void unarchive(active)}>Unarchive</button> : <button type="button" onClick={() => void archive(active)}>Archive</button>)}<button type="button" onClick={() => void loadViewers(active, true)}>Viewers</button><button type="button" onClick={() => void remove(active)}>Delete</button></> :
            <><span>{active.my_reaction ? "You reacted" : "React"}</span>{(["heart","clap","laugh","fire"] as const).map((reaction, index) => <button type="button" key={reaction} aria-label={reaction} aria-pressed={active.my_reaction === reaction} onClick={() => void reactTo(active, reaction)}>{["❤️","👏","😂","🔥"][index]}</button>)}</>}
        </footer>
        <section className="blueski-story-replies" aria-label="Story replies">
          <div className="blueski-story-replies-heading"><b>Replies</b><small>{replies.length}{replyHasMore ? "+" : ""}</small></div>
          {replyError && <p className="blueski-story-error" role="alert">{replyError}</p>}
          {!replies.length && replyLoading && <p className="blueski-story-reply-empty">Loading replies…</p>}
          {!replies.length && !replyLoading && !replyError && <p className="blueski-story-reply-empty">Start a thoughtful conversation about this Story.</p>}
          <div className="blueski-story-reply-list">
            {replies.map(reply => <article className="blueski-story-reply" key={reply.id}>
              <span className="blueski-story-reply-avatar">{reply.avatar_url ? <img src={reply.avatar_url} alt="" loading="lazy" /> : (reply.display_name || "M").slice(0, 1).toUpperCase()}</span>
              <div><b>{reply.display_name}</b>{reply.handle && <small>@{reply.handle}</small>}<p>{reply.body}</p></div>
              {(reply.user_id === accountKey || active.user_id === accountKey) && <button type="button" aria-label="Remove reply" onClick={() => void removeReply(reply)}>×</button>}
            </article>)}
          </div>
          {replyHasMore && <button type="button" className="blueski-story-replies-more" disabled={replyLoading} onClick={() => void loadReplies(active, false)}>{replyLoading ? "Loading…" : "Load more replies"}</button>}
          {signedIn ? <form className="blueski-story-reply-form" onSubmit={sendReply}>
            <input aria-label="Write a Story reply" value={replyDraft} onChange={event => setReplyDraft(event.currentTarget.value)} maxLength={1000} placeholder="Reply to this Story…" />
            <button type="submit" disabled={replyBusy || !replyDraft.trim()}>{replyBusy ? "Sending…" : "Reply"}</button>
          </form> : <button type="button" className="blueski-story-replies-signin" onClick={onSignIn}>Sign in to reply</button>}
        </section>
      </article>
    </div>}
    {archiveAvailable && archiveOpen && <div className="blueski-story-viewers-overlay" role="dialog" aria-modal="true" aria-label="Story archive" onMouseDown={event => { if (event.target === event.currentTarget) setArchiveOpen(false); }}>
      <section className="blueski-story-viewers blueski-story-archive">
        <header><div><b>Your Story archive</b><small>Only you can see Stories saved here, including after their 24-hour expiry.</small></div><button type="button" aria-label="Close Story archive" onClick={() => setArchiveOpen(false)}>×</button></header>
        {archiveError && <p className="blueski-story-error" role="alert">{archiveError}</p>}
        {!archiveStories.length && archiveLoading && <p className="blueski-story-empty">Loading archive…</p>}
        {!archiveStories.length && !archiveLoading && !archiveError && <p className="blueski-story-empty">Your archive is empty. Save an active Story before it expires.</p>}
        <div className="blueski-story-viewer-list">
          {archiveStories.map(story => <div className="blueski-story-archive-row" key={story.id}>
            <button type="button" className="blueski-story-archive-open" onClick={() => { setActive(story); setArchiveOpen(false); }}>
              <b>{story.body?.slice(0,100) || (story.mime_type?.startsWith("video/") ? "Video Story" : "Photo Story")}</b>
              <small>{story.archived_at || story.created_at} · {story.audience === "public" ? "Public" : "Followers"}</small>
            </button>
            <button type="button" onClick={() => void unarchive(story)}>Remove</button>
          </div>)}
        </div>
        {archiveHasMore && <button type="button" className="blueski-story-viewers-more" disabled={archiveLoading} onClick={() => void loadArchive(false)}>{archiveLoading ? "Loading…" : "Load more"}</button>}
      </section>
    </div>}
    {viewerStory && <div className="blueski-story-viewers-overlay" role="dialog" aria-modal="true" aria-label="Story viewers" onMouseDown={event => { if (event.target === event.currentTarget) closeViewers(); }}>
      <section className="blueski-story-viewers">
        <header><div><b>Story viewers</b><small>{viewers.length} loaded · newest first</small></div><button type="button" aria-label="Close viewers" onClick={closeViewers}>×</button></header>
        {viewersError && <p className="blueski-story-error" role="alert">{viewersError}</p>}
        {!viewers.length && viewersLoading && <p className="blueski-story-empty">Loading viewers…</p>}
        {!viewers.length && !viewersLoading && !viewersError && <p className="blueski-story-empty">No viewers yet.</p>}
        <div className="blueski-story-viewer-list">
          {viewers.map(viewer => <div className="blueski-story-viewer-row" key={viewer.id}>
            <span className="blueski-story-avatar">{viewer.avatar_url ? <img src={viewer.avatar_url} alt="" loading="lazy" /> : (viewer.display_name || "M").slice(0, 1).toUpperCase()}</span>
            <span><b>{viewer.display_name}</b>{viewer.handle && <small>@{viewer.handle}</small>}</span>
            <time>{viewer.viewed_at}</time>
          </div>)}
        </div>
        {viewersHasMore && <button type="button" className="blueski-story-viewers-more" disabled={viewersLoading} onClick={() => void loadViewers(viewerStory, false)}>{viewersLoading ? "Loading…" : "Load more viewers"}</button>}
        {viewersLoading && viewers.length > 0 && <p className="blueski-story-empty">Loading more viewers…</p>}
      </section>
    </div>}
  </section>;
}
