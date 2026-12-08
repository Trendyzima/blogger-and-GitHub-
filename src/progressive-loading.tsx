import React from "react";
import "./progressive-loading.css";

type LazySectionProps = {
  children: React.ReactNode;
  label?: string;
  minHeight?: number;
  rootMargin?: string;
};

/** Mounts expensive page sections only when they approach the viewport. */
export function LazySection({
  children,
  label = "Loading section",
  minHeight = 120,
  rootMargin = "480px 0px",
}: LazySectionProps) {
  const host = React.useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (visible) return;
    const node = host.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin, threshold: 0.01 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible, rootMargin]);

  return (
    <div ref={host} className="tg-lazy-section" aria-busy={!visible}>
      {visible ? children : (
        <div className="tg-lazy-placeholder" role="status" aria-label={label} style={{ minHeight }}>
          <span className="tg-lazy-indicator" aria-hidden="true" />
          <span>{label}</span>
        </div>
      )}
    </div>
  );
}

type ProgressiveListProps<T> = {
  items: T[];
  initialCount?: number;
  step?: number;
  resetKey?: string | number;
  renderItem: (item: T, index: number) => React.ReactNode;
  label?: string;
  className?: string;
};

/** Bounds DOM work and media requests while preserving an explicit Load more path. */
export function ProgressiveList<T>({
  items,
  initialCount = 8,
  step = 8,
  resetKey,
  renderItem,
  label = "Load more",
  className,
}: ProgressiveListProps<T>) {
  const [limit, setLimit] = React.useState(initialCount);
  React.useEffect(() => setLimit(initialCount), [initialCount, resetKey]);
  const visible = items.slice(0, limit);
  return (
    <>
      {className ? <div className={className}>{visible.map(renderItem)}</div> : visible.map(renderItem)}
      {items.length > limit && (
        <div className="tg-progressive-more">
          <button type="button" onClick={() => setLimit((current) => Math.min(items.length, current + step))}>
            {label} ({items.length - limit} remaining)
          </button>
        </div>
      )}
    </>
  );
}
