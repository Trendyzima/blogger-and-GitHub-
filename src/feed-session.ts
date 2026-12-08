export type FeedSessionActivity = {
  articleOpen?: boolean;
  videoPlaying?: boolean;
};

/** A feed generation may be prepared at any time, but must not replace content
 * while the member is actively consuming an article or video. */
export function shouldDeferFeedSwap(activity: FeedSessionActivity): boolean {
  return activity.articleOpen === true || activity.videoPlaying === true;
}

/** Put genuinely new items first while retaining the visible order of everything
 * already loaded. This avoids duplicate cards and prevents a refresh from jumping
 * the reader through an existing timeline. */
export function mergeFreshFeedPreservingExisting<T>(
  existing: T[],
  incoming: T[],
  keyOf: (item: T) => string,
): T[] {
  const known = new Set(existing.map(keyOf));
  const seenIncoming = new Set<string>();
  const fresh = incoming.filter((item) => {
    const key = keyOf(item);
    if (!key || known.has(key) || seenIncoming.has(key)) return false;
    seenIncoming.add(key);
    return true;
  });
  return [...fresh, ...existing];
}
