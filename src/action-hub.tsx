import React from "react";
import type { AppPage } from "./app-navigation";

type Action = { id: string; label: string; detail: string; page?: AppPage; keywords: string[]; run?: "create" | "refresh" | "theme" | "search" };
const ACTIONS: Action[] = [
  { id: "home", label: "Home timeline", detail: "Return to your unified timeline", page: "home", keywords: ["feed", "latest", "for you"] },
  { id: "explore", label: "Explore", detail: "Discover creators, topics and conversations", page: "explore", keywords: ["discover", "topics"] },
  { id: "search", label: "Search everything", detail: "Find people, posts, videos and communities", page: "search", keywords: ["find", "lookup"], run: "search" },
  { id: "create", label: "Create a post", detail: "Publish a conversation or media post", keywords: ["write", "publish", "compose"], run: "create" },
  { id: "videos", label: "Watch videos", detail: "Open the shared public video feed", page: "videos", keywords: ["reels", "media", "watch"] },
  { id: "messages", label: "Messages", detail: "Continue private conversations", page: "messages", keywords: ["dm", "inbox", "chat"] },
  { id: "notifications", label: "Notifications", detail: "See replies, follows and activity", page: "notifications", keywords: ["alerts", "activity"] },
  { id: "questions", label: "Questions & answers", detail: "Ask, answer and explore knowledge", page: "questions", keywords: ["quora", "answers", "help"] },
  { id: "communities", label: "Communities", detail: "Join topic-led discussions", page: "communities", keywords: ["groups", "spaces"] },
  { id: "feeds", label: "Custom feeds", detail: "Choose and arrange your own timelines", page: "feeds", keywords: ["bluesky", "algorithms", "lists"] },
  { id: "people", label: "People", detail: "Find and follow creators", page: "people", keywords: ["members", "creators"] },
  { id: "trending", label: "Trending", detail: "See topics gaining momentum", page: "trending", keywords: ["trends", "popular"] },
  { id: "marketplace", label: "Marketplace", detail: "Explore products and creator commerce", page: "marketplace", keywords: ["shop", "store"] },
  { id: "federation", label: "Fediverse", detail: "Explore connected open social networks", page: "federation", keywords: ["activitypub", "bluesky", "open social"] },
  { id: "curation", label: "Lists & starter packs", detail: "Organize people and discovery", page: "curation", keywords: ["curate", "lists"] },
  { id: "posts", label: "All posts", detail: "Browse the public post inventory", page: "posts", keywords: ["timeline", "articles"] },
  { id: "profile", label: "Your profile", detail: "Open your public Testagram identity", page: "profile", keywords: ["account", "me"] },
  { id: "saved", label: "Saved posts", detail: "Return to posts you bookmarked", page: "saved", keywords: ["bookmarks", "reading list"] },
  { id: "mentions", label: "Mentions", detail: "Find conversations that mention you", page: "mentions", keywords: ["at", "tagged"] },
  { id: "pages", label: "Community Pages", detail: "Visit creator and community pages", page: "pages", keywords: ["publisher", "brand"] },
  { id: "media", label: "Photos & media", detail: "Open your registered media library", page: "media", keywords: ["images", "library"] },
  { id: "video-history", label: "Video history", detail: "Continue videos you watched before", page: "video-history", keywords: ["watch history", "resume"] },
  { id: "monetization", label: "Creator Studio", detail: "Manage creator tools and monetization", page: "monetization", keywords: ["earnings", "creator"] },
  { id: "moderation", label: "Moderation", detail: "Review reports and community safety", page: "moderation", keywords: ["reports", "safety", "admin"] },
  { id: "about", label: "About Testagram", detail: "Learn about the platform", page: "about", keywords: ["help", "information"] },
  { id: "settings", label: "Settings", detail: "Manage your account and preferences", page: "settings", keywords: ["preferences", "account"] },
  { id: "refresh", label: "Refresh current feed", detail: "Fetch the latest eligible public content", keywords: ["reload", "sync"], run: "refresh" },
  { id: "theme", label: "Switch appearance", detail: "Toggle light and dark mode", keywords: ["dark", "light", "theme"], run: "theme" },
];

export function ActionHub({ onNavigate, onCreate, onRefresh, onToggleTheme, isModerator = false }: {
  onNavigate: (page: AppPage) => void;
  onCreate: () => void;
  onRefresh: () => void;
  onToggleTheme: () => void;
  isModerator?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  const dialog = React.useRef<HTMLElement>(null);
  const focusReturn = React.useRef<HTMLElement | null>(null);
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(value => {
          if (!value) focusReturn.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          return !value;
        });
        setQuery(""); setActiveIndex(0);
      } else if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  React.useEffect(() => {
    if (!open) {
      if (focusReturn.current?.isConnected) focusReturn.current.focus();
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    input.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.requestAnimationFrame(() => {
        if (focusReturn.current?.isConnected) focusReturn.current.focus();
      });
    };
  }, [open]);
  const visible = ACTIONS.filter(action => (action.id !== "moderation" || isModerator) && (action.label + " " + action.detail + " " + action.keywords.join(" ")).toLowerCase().includes(query.trim().toLowerCase()));
  React.useEffect(() => { setActiveIndex(index => Math.min(index, Math.max(0, visible.length - 1))); }, [query, visible.length]);
  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab") return;
    const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled]),a[href],[tabindex]:not([tabindex='-1'])") || []).filter(item => item.getAttribute("aria-hidden") !== "true");
    if (!items.length) { event.preventDefault(); dialog.current?.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && visible.length) { event.preventDefault(); setActiveIndex(index => (index + 1) % visible.length); }
    else if (event.key === "ArrowUp" && visible.length) { event.preventDefault(); setActiveIndex(index => (index - 1 + visible.length) % visible.length); }
    else if (event.key === "Enter" && visible[activeIndex]) { event.preventDefault(); run(visible[activeIndex]); }
  };
  const run = (action: Action) => {
    setOpen(false); setQuery("");
    if (action.page) onNavigate(action.page);
    else if (action.run === "create") onCreate();
    else if (action.run === "refresh") onRefresh();
    else if (action.run === "theme") onToggleTheme();
    else if (action.run === "search") onNavigate("search");
  };
  return <>
    <button type="button" className="testagram-action-launcher" onClick={event => { focusReturn.current = event.currentTarget; setOpen(true); setQuery(""); setActiveIndex(0); }} aria-haspopup="dialog" aria-expanded={open} aria-controls="testagram-action-dialog" aria-label="Open Testagram action hub" title="Action hub · Ctrl/⌘ K"><span aria-hidden="true">✳</span><small>Actions</small></button>
    {open && <div className="testagram-action-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section ref={dialog} id="testagram-action-dialog" className="testagram-action-dialog" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="testagram-action-title" onKeyDown={handleDialogKeyDown}>
        <header><div><span>TESTAGRAM COMMAND NETWORK</span><h2 id="testagram-action-title">What do you want to do?</h2></div><button type="button" onClick={() => setOpen(false)} aria-label="Close action hub">×</button></header>
        <label className="testagram-action-search"><span aria-hidden="true">⌕</span><input ref={input} role="combobox" aria-autocomplete="list" aria-expanded={visible.length > 0} aria-controls="testagram-action-results" aria-activedescendant={visible[activeIndex] ? "testagram-action-" + visible[activeIndex].id : undefined} value={query} onChange={event => { setQuery(event.currentTarget.value); setActiveIndex(0); }} onKeyDown={handleSearchKeyDown} placeholder="Search actions, features and destinations…" /><kbd>↑↓</kbd><kbd>↵</kbd><kbd>ESC</kbd></label>
        <div id="testagram-action-results" className="testagram-action-results" role="listbox" aria-label="Available Testagram actions">
          {visible.map((action, index) => <button type="button" role="option" className="testagram-action-item" id={"testagram-action-" + action.id} key={action.id} aria-selected={index === activeIndex} onMouseEnter={() => setActiveIndex(index)} onClick={() => run(action)}>
            <span className="testagram-action-index">{String(index + 1).padStart(2, "0")}</span><span><b>{action.label}</b><small>{action.detail}</small></span><kbd>↵</kbd>
          </button>)}
          {!visible.length && <p className="testagram-action-empty">No matching actions. Try a feature name or keyword.</p>}
        </div>
        <footer><span>One action layer across your Testagram features</span><span><kbd>CTRL</kbd> + <kbd>K</kbd> to reopen</span></footer>
      </section>
    </div>}
  </>;
}
