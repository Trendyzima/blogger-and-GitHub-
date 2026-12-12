import React from "react";

type Action = { id: string; label: string; detail: string; keywords: string[]; run: "create" | "refresh" | "theme" };
const ACTIONS: Action[] = [
  { id: "create", label: "Create a post", detail: "Publish a conversation or media post", keywords: ["write", "publish", "compose", "post"], run: "create" },
  { id: "refresh", label: "Refresh current feed", detail: "Fetch the latest eligible public content", keywords: ["reload", "sync", "update"], run: "refresh" },
  { id: "theme", label: "Switch appearance", detail: "Toggle light and dark mode", keywords: ["dark", "light", "theme", "display"], run: "theme" },
];

export function ActionHub({ onCreate, onRefresh, onToggleTheme }: {
  onCreate: () => void;
  onRefresh: () => void;
  onToggleTheme: () => void;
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
  const visible = ACTIONS.filter(action => (action.label + " " + action.detail + " " + action.keywords.join(" ")).toLowerCase().includes(query.trim().toLowerCase()));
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
    if (action.run === "create") onCreate();
    else if (action.run === "refresh") onRefresh();
    else if (action.run === "theme") onToggleTheme();
  };
  return <>
    <button type="button" className="testagram-action-launcher" onClick={event => { focusReturn.current = event.currentTarget; setOpen(true); setQuery(""); setActiveIndex(0); }} aria-haspopup="dialog" aria-expanded={open} aria-controls="testagram-action-dialog" aria-label="Open Testagram action hub" title="Action hub · Ctrl/⌘ K"><span aria-hidden="true">✳</span><small>Actions</small></button>
    {open && <div className="testagram-action-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section ref={dialog} id="testagram-action-dialog" className="testagram-action-dialog" role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="testagram-action-title" onKeyDown={handleDialogKeyDown}>
        <header><div><span>TESTAGRAM QUICK ACTIONS</span><h2 id="testagram-action-title">Take a quick action</h2></div><button type="button" onClick={() => setOpen(false)} aria-label="Close action hub">×</button></header>
        <label className="testagram-action-search"><span aria-hidden="true">⌕</span><input ref={input} role="combobox" aria-autocomplete="list" aria-expanded={visible.length > 0} aria-controls="testagram-action-results" aria-activedescendant={visible[activeIndex] ? "testagram-action-" + visible[activeIndex].id : undefined} value={query} onChange={event => { setQuery(event.currentTarget.value); setActiveIndex(0); }} onKeyDown={handleSearchKeyDown} placeholder="Find a quick action…" /><kbd>↑↓</kbd><kbd>↵</kbd><kbd>ESC</kbd></label>
        <div id="testagram-action-results" className="testagram-action-results" role="listbox" aria-label="Available Testagram actions">
          {visible.map((action, index) => <button type="button" role="option" className="testagram-action-item" id={"testagram-action-" + action.id} key={action.id} aria-selected={index === activeIndex} onMouseEnter={() => setActiveIndex(index)} onClick={() => run(action)}>
            <span className="testagram-action-index">{String(index + 1).padStart(2, "0")}</span><span><b>{action.label}</b><small>{action.detail}</small></span><kbd>↵</kbd>
          </button>)}
          {!visible.length && <p className="testagram-action-empty">No matching actions. Try a feature name or keyword.</p>}
        </div>
        <footer><span>Your destinations now live in the Home mosaic</span><span><kbd>CTRL</kbd> + <kbd>K</kbd> to reopen</span></footer>
      </section>
    </div>}
  </>;
}
