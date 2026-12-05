import React from "react";
import { createRoot } from "react-dom/client";
import { BLOG_HOME, loadBloggerFeed, type SocialPost } from "./blogger";
import "./style.css";

type FeedView = "latest" | "media" | "saved";

function timeAgo(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  const minutes = Math.max(1, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  if (minutes < 10080) return Math.floor(minutes / 1440) + "d";
  return date.toLocaleDateString();
}

function excerpt(html: string) {
  const node = document.createElement("div");
  node.innerHTML = html;
  return (node.textContent || "").replace(/\\s+/g, " ").trim();
}

function readSaved(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem("flixnet:saved-posts") || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function App() {
  const [posts, setPosts] = React.useState<SocialPost[]>([]);
  const [totalPosts, setTotalPosts] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [activeLabel, setActiveLabel] = React.useState("All");
  const [view, setView] = React.useState<FeedView>("latest");
  const [savedIds, setSavedIds] = React.useState<string[]>(readSaved);
  const [refreshing, setRefreshing] = React.useState(false);
  const [notice, setNotice] = React.useState("");

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const result = await loadBloggerFeed(50);
      setPosts(result.posts);
      setTotalPosts(result.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Blogger posts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => { void refresh(); }, [refresh]);
  React.useEffect(() => {
    try { localStorage.setItem("flixnet:saved-posts", JSON.stringify(savedIds)); } catch { /* storage may be unavailable */ }
  }, [savedIds]);

  const labels = ["All", ...Array.from(new Set(posts.flatMap(post => post.labels))).sort((a, b) => a.localeCompare(b))];
  const filteredPosts = posts.filter(post => {
    const matchesLabel = activeLabel === "All" || post.labels.includes(activeLabel);
    const matchesQuery = [post.title, excerpt(post.html), post.author, ...post.labels].join(" ").toLowerCase().includes(query.toLowerCase());
    const matchesView = view === "latest" || (view === "media" && Boolean(post.image)) || (view === "saved" && savedIds.includes(post.id));
    return matchesLabel && matchesQuery && matchesView;
  });

  function toggleSaved(id: string) {
    setSavedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }

  async function sharePost(post: SocialPost) {
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, url: post.url });
      } else {
        await navigator.clipboard.writeText(post.url);
        setNotice("Post link copied.");
        window.setTimeout(() => setNotice(""), 2200);
      }
    } catch {
      // A dismissed share sheet is not an error.
    }
  }

  const pageTitle = view === "media" ? "Photo & video posts" : view === "saved" ? "Your saved posts" : "Community feed";

  return (
    <>
      <header className="top">
        <a className="brand" href="#home" aria-label="Flixnet home"><span className="brand-mark">f</span> flixnet</a>
        <label className="search">⌕ <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search posts, people and topics…" aria-label="Search posts and topics" /></label>
        <nav className="topnav" aria-label="Main navigation">
          <button className={view === "latest" ? "active" : ""} onClick={() => setView("latest")}>⌂ <span>Feed</span></button>
          <button className={view === "media" ? "active" : ""} onClick={() => setView("media")}>▧ <span>Media</span></button>
          <button className={view === "saved" ? "active" : ""} onClick={() => setView("saved")}>▣ <span>Saved</span></button>
        </nav>
        <a className="blog-link" href="https://www.blogger.com/">Create on Blogger ↗</a>
      </header>

      <div className="layout">
        <aside className="left">
          <div className="profile-mini"><span className="avatar">F</span><div><b>Flixnet community</b><small>Public Blogger community</small></div></div>
          <button className={view === "latest" ? "side active" : "side"} onClick={() => setView("latest")}>⌂ <span>Home feed</span></button>
          <button className={view === "media" ? "side active" : "side"} onClick={() => setView("media")}>▧ <span>Photos & media</span></button>
          <button className={view === "saved" ? "side active" : "side"} onClick={() => setView("saved")}>▣ <span>Saved posts</span></button>
          <a className="side" href={BLOG_HOME + "search"}>⌕ <span>Explore Blogger</span></a>
          <a className="side" href={BLOG_HOME + "p/about.html"}>◎ <span>About this blog</span></a>
          <div className="side-label">PUBLISHING</div>
          <a className="side" href="https://www.blogger.com/">✎ <span>Blogger dashboard</span></a>
          <div className="left-note">Discover stories and conversations from the Flixnet community.<br /><b>Posts and media stay on Blogger.</b></div>
        </aside>

        <main id="home">
          <section className="welcome">
            <div><span className="eyebrow">BLOGGER-POWERED SOCIAL</span><h1>Your community, in motion.</h1><p>Stories, conversations, photos and videos — together in one feed.</p></div>
            <span className="welcome-icon">✳</span>
          </section>

          <section className="source-strip">
            <span className="live-dot" />
            <span><b>Connected to Blogger</b><small>Live public feed · {totalPosts.toLocaleString()} posts available · {posts.length} loaded</small></span>
            <button onClick={() => void refresh()} disabled={refreshing}>{refreshing ? "Refreshing…" : "↻ Refresh"}</button>
          </section>

          <section className="composer-card">
            <span className="avatar">F</span>
            <div><b>Have something to share?</b><small>Create a post in your Blogger dashboard.</small></div>
            <a href="https://www.blogger.com/" className="primary-link">Write a post</a>
          </section>

          <div className="feed-head"><b>{pageTitle}</b><a href={BLOG_HOME}>View original blog ↗</a></div>
          <div className="view-tabs" role="tablist" aria-label="Feed type">
            <button role="tab" aria-selected={view === "latest"} className={view === "latest" ? "selected" : ""} onClick={() => setView("latest")}>Latest</button>
            <button role="tab" aria-selected={view === "media"} className={view === "media" ? "selected" : ""} onClick={() => setView("media")}>Media</button>
            <button role="tab" aria-selected={view === "saved"} className={view === "saved" ? "selected" : ""} onClick={() => setView("saved")}>Saved ({savedIds.length})</button>
          </div>
          <div className="filters" aria-label="Filter by Blogger label">
            {labels.map(label => <button key={label} className={activeLabel === label ? "selected" : ""} onClick={() => setActiveLabel(label)}>{label}</button>)}
          </div>

          {notice && <div className="notice" role="status">{notice}</div>}
          {loading && <div className="state-card">Connecting to the Blogger feed…</div>}
          {!loading && error && <div className="state-card error"><b>We couldn't load the Blogger feed.</b><p>{error}</p><button className="primary" onClick={() => void refresh()}>Try again</button><a href={BLOG_HOME}>Open the original Blogger site</a></div>}
          {!loading && !error && filteredPosts.length === 0 && <div className="state-card">{view === "saved" ? "You haven't saved any posts on this device yet." : "No matching posts. Try another search or label."}</div>}

          <div className="feed">
            {filteredPosts.map(post => {
              const saved = savedIds.includes(post.id);
              const summary = excerpt(post.html);
              return (
                <article className="post" key={post.id}>
                  <div className="post-head">
                    <span className="avatar">{post.author.slice(0, 1).toUpperCase()}</span>
                    <div className="post-author"><b>{post.author}</b><small>{timeAgo(post.published)} · Blogger</small></div>
                    <a className="more" href={post.url} aria-label="Open original post">↗</a>
                  </div>
                  <h2 className="post-title"><a href={post.url}>{post.title}</a></h2>
                  {post.image && <a href={post.url} className="post-image-link"><img className="post-image" src={post.image} alt={post.title} loading="lazy" /></a>}
                  <p className="post-text">{summary.slice(0, 520)}{summary.length > 520 ? "…" : ""}</p>
                  {post.labels.length > 0 && <div className="post-labels">{post.labels.map(label => <button key={label} onClick={() => { setActiveLabel(label); setView("latest"); }}>#{label}</button>)}</div>}
                  <div className="post-actions">
                    <a href={post.commentsUrl}>▢ <span>Comments</span></a>
                    <button onClick={() => toggleSaved(post.id)} aria-pressed={saved}>{saved ? "▣" : "▢"} <span>{saved ? "Saved" : "Save"}</span></button>
                    <button onClick={() => void sharePost(post)}>↗ <span>Share</span></button>
                    <a href={post.url}>⌁ <span>Open post</span></a>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="prototype-note">Blogger is the source of truth for posts, images, labels and comments. Saved posts are stored only in this browser. Shared likes, follows, accounts and private messages require a connected application backend and are not simulated here.</p>
        </main>

        <aside className="right">
          <section className="right-card"><div className="section-head"><b>About Flixnet</b></div><p className="right-copy">A social reading and discovery experience built around your existing Blogger community.</p><a className="right-action" href={BLOG_HOME}>Visit the Blogger home ↗</a></section>
          <section className="right-card"><div className="section-head"><b>Topics to explore</b></div>{labels.slice(1, 11).map(label => <button className="label-row" key={label} onClick={() => { setActiveLabel(label); setView("latest"); }}># {label}</button>)}{labels.length === 1 && <small className="muted">Topics appear as posts are labelled.</small>}</section>
          <section className="right-card"><div className="section-head"><b>Platform status</b></div><p className="right-copy">Content feed: Blogger<br />Frontend delivery: GitHub Pages<br />Comments: Blogger<br />Social accounts: backend not connected</p></section>
          <footer>Content hosted by Blogger · Interface built with GitHub<br />© 2026 Flixnet Social</footer>
        </aside>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
