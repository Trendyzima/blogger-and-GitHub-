import React from "react";
import "./bookmark-collections.css";

type SavedPostOption = { postKey: string; title: string; author: string };
type Collection = { id: string; name: string; description: string; item_count: number };
type CollectionItem = {
  id: string;
  post_key: string;
  title: string;
  content: string;
  source: string;
  author?: { display_name?: string; username?: string };
  collection?: { tags?: string[]; note?: string };
};

async function requestJson(apiBase: string, path: string, init: RequestInit = {}) {
  const response = await fetch(apiBase + path, {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: { "content-type": "application/json", ...(init.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Bookmark collections are temporarily unavailable.");
  return data;
}

export function BookmarkCollections(props: {
  apiBase: string;
  accountKey: string;
  signedIn: boolean;
  savedPosts: SavedPostOption[];
  onOpenPost: (postKey: string) => void;
}) {
  const { apiBase, accountKey, signedIn, savedPosts, onOpenPost } = props;
  const [collections, setCollections] = React.useState<Collection[]>([]);
  const [activeId, setActiveId] = React.useState("");
  const [items, setItems] = React.useState<CollectionItem[]>([]);
  const [nextCursor, setNextCursor] = React.useState("");
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [editName, setEditName] = React.useState("");
  const [editDescription, setEditDescription] = React.useState("");
  const [selectedPost, setSelectedPost] = React.useState("");
  const [note, setNote] = React.useState("");
  const [tags, setTags] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [appliedQuery, setAppliedQuery] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const activeCollection = collections.find((item) => item.id === activeId);

  const refreshCollections = React.useCallback(async () => {
    const data = await requestJson(apiBase, "/api/bookmark-collections");
    setCollections(Array.isArray(data.collections) ? data.collections : []);
  }, [apiBase]);

  React.useEffect(() => {
    let active = true;
    setCollections([]);
    setActiveId("");
    setItems([]);
    setError("");
    if (!signedIn || !apiBase) return () => { active = false; };
    void requestJson(apiBase, "/api/bookmark-collections")
      .then((data) => {
        if (active) setCollections(Array.isArray(data.collections) ? data.collections : []);
      })
      .catch((reason) => { if (active) setError(reason.message || "Could not load collections."); });
    return () => { active = false; };
  }, [apiBase, accountKey, signedIn]);

  React.useEffect(() => {
    setEditName(activeCollection?.name || "");
    setEditDescription(activeCollection?.description || "");
    setConfirmDelete(false);
  }, [activeId, activeCollection?.name, activeCollection?.description]);

  const loadItems = React.useCallback(async (before = "", append = false) => {
    if (!activeId) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "20" });
      if (appliedQuery) params.set("q", appliedQuery);
      if (before) params.set("before", before);
      const data = await requestJson(apiBase, "/api/bookmark-collections/" + encodeURIComponent(activeId) + "/items?" + params.toString());
      const page = Array.isArray(data.data?.posts) ? data.data.posts : [];
      setItems((current) => append ? [...current, ...page] : page);
      setNextCursor(data.data?.next_cursor || "");
      setHasMore(!!data.data?.has_more);
    } catch (reason: any) {
      setError(reason?.message || "Could not load collection items.");
    } finally {
      setLoading(false);
    }
  }, [apiBase, activeId, appliedQuery]);

  React.useEffect(() => {
    setItems([]);
    setNextCursor("");
    setHasMore(false);
    if (activeId) void loadItems();
  }, [activeId, appliedQuery, loadItems]);

  async function createCollection(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const data = await requestJson(apiBase, "/api/bookmark-collections", {
        method: "POST", body: JSON.stringify({ name, description }),
      });
      await refreshCollections();
      setName(""); setDescription("");
      if (data.collection?.id) setActiveId(data.collection.id);
    } catch (reason: any) { setError(reason?.message || "Could not create collection."); }
    finally { setBusy(false); }
  }

  async function saveCollection(event: React.FormEvent) {
    event.preventDefault();
    if (!activeId) return;
    setBusy(true); setError("");
    try {
      await requestJson(apiBase, "/api/bookmark-collections/" + encodeURIComponent(activeId), {
        method: "PATCH", body: JSON.stringify({ name: editName, description: editDescription }),
      });
      await refreshCollections();
    } catch (reason: any) { setError(reason?.message || "Could not update collection."); }
    finally { setBusy(false); }
  }

  async function deleteCollection() {
    if (!activeId) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    setBusy(true); setError("");
    try {
      await requestJson(apiBase, "/api/bookmark-collections/" + encodeURIComponent(activeId), { method: "DELETE" });
      setCollections((current) => current.filter((item) => item.id !== activeId));
      setActiveId(""); setItems([]); setConfirmDelete(false);
    } catch (reason: any) { setError(reason?.message || "Could not delete collection."); }
    finally { setBusy(false); }
  }

  async function addSavedPost(event: React.FormEvent) {
    event.preventDefault();
    if (!activeId || !selectedPost) return;
    setBusy(true); setError("");
    const cleanTags = tags.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 10);
    try {
      await requestJson(apiBase, "/api/bookmark-collections/" + encodeURIComponent(activeId) + "/items", {
        method: "POST", body: JSON.stringify({ postKey: selectedPost, note, tags: cleanTags }),
      });
      setSelectedPost(""); setNote(""); setTags("");
      await refreshCollections();
      await loadItems();
    } catch (reason: any) { setError(reason?.message || "Could not add this bookmark."); }
    finally { setBusy(false); }
  }

  async function removeItem(postKey: string) {
    if (!activeId) return;
    setBusy(true); setError("");
    try {
      await requestJson(apiBase, "/api/bookmark-collections/" + encodeURIComponent(activeId) + "/items", {
        method: "DELETE", body: JSON.stringify({ postKey }),
      });
      setItems((current) => current.filter((item) => item.post_key !== postKey));
      await refreshCollections();
    } catch (reason: any) { setError(reason?.message || "Could not remove this bookmark."); }
    finally { setBusy(false); }
  }

  if (!signedIn) return <section className="bookmark-collections"><h3>Private bookmark collections</h3><p>Sign in to organize saved posts into private collections.</p></section>;
  if (!apiBase) return <section className="bookmark-collections"><p>Bookmark collections are unavailable while the API is disconnected.</p></section>;

  return (
    <section className="bookmark-collections" aria-label="Private bookmark collections">
      <header className="bookmark-collections-heading">
        <div><span className="eyebrow">YOUR LIBRARY</span><h3>Private collections</h3><p>Group saved posts into searchable collections. Only you can see them.</p></div>
        <span className="bookmark-collections-count">{collections.length} / 100</span>
      </header>
      {error && <p className="bookmark-collections-error" role="alert">{error}</p>}
      <form className="bookmark-collection-create" onSubmit={createCollection}>
        <label>Collection name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="e.g. Ideas to revisit"/></label>
        <label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={280} placeholder="What belongs in this collection?"/></label>
        <button type="submit" disabled={busy || !name.trim()}>Create collection</button>
      </form>
      {collections.length > 0 && <div className="bookmark-collection-grid" aria-label="Your collections">
        {collections.map((collection) => <button type="button" key={collection.id} className={activeId === collection.id ? "active" : ""} onClick={() => { setActiveId(collection.id); setQuery(""); setAppliedQuery(""); }}>
          <strong>{collection.name}</strong><span>{collection.item_count} saved posts</span><small>{collection.description || "Private collection"}</small>
        </button>)}
      </div>}
      {!collections.length && <p className="bookmark-collection-empty">Create your first collection to organize posts you want to return to.</p>}
      {activeCollection && <div className="bookmark-collection-detail">
        <form className="bookmark-collection-edit" onSubmit={saveCollection}>
          <label>Name<input value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={80} required/></label>
          <label>Description<input value={editDescription} onChange={(event) => setEditDescription(event.target.value)} maxLength={280}/></label>
          <button type="submit" disabled={busy || !editName.trim()}>Save details</button>
          <button type="button" className="danger" onClick={() => void deleteCollection()} disabled={busy}>{confirmDelete ? "Confirm delete" : "Delete collection"}</button>
        </form>
        <form className="bookmark-collection-search" onSubmit={(event) => { event.preventDefault(); setAppliedQuery(query.trim()); }}>
          <label>Search this collection<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles, text and tags"/></label>
          <button type="submit">Search</button>
          {appliedQuery && <button type="button" onClick={() => { setQuery(""); setAppliedQuery(""); }}>Clear</button>}
        </form>
        <form className="bookmark-collection-add" onSubmit={addSavedPost}>
          <label>Add a saved post<select value={selectedPost} onChange={(event) => setSelectedPost(event.target.value)} required>
            <option value="">Choose a bookmark…</option>
            {savedPosts.map((post) => <option key={post.postKey} value={post.postKey}>{post.title} — {post.author}</option>)}
          </select></label>
          <label>Private note<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} placeholder="Why did you save it?"/></label>
          <label>Tags<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="ideas, research, read later"/></label>
          <button type="submit" disabled={busy || !selectedPost}>Add to collection</button>
        </form>
        {loading && <p className="bookmark-collection-status" role="status">Loading saved posts…</p>}
        {!loading && !items.length && <p className="bookmark-collection-empty">No posts in this collection yet. Add one from your bookmarks above.</p>}
        <div className="bookmark-collection-items">
          {items.map((item) => <article key={item.post_key}>
            <div className="bookmark-collection-item-meta"><span>{item.source}</span><span>{item.author?.display_name || item.author?.username || "Member"}</span></div>
            <h4>{item.title || "Saved post"}</h4>
            <p>{(item.content || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 240)}</p>
            {item.collection?.note && <blockquote>{item.collection.note}</blockquote>}
            {!!item.collection?.tags?.length && <div className="bookmark-collection-tags">{item.collection.tags.map((tag) => <span key={tag}>#{tag}</span>)}</div>}
            <div className="bookmark-collection-item-actions"><button type="button" onClick={() => onOpenPost(item.post_key)}>Open post</button><button type="button" className="danger" onClick={() => void removeItem(item.post_key)} disabled={busy}>Remove</button></div>
          </article>)}
        </div>
        {hasMore && <button type="button" className="bookmark-collection-more" disabled={loading || !nextCursor} onClick={() => void loadItems(nextCursor, true)}>Load more posts</button>}
      </div>}
    </section>
  );
}
