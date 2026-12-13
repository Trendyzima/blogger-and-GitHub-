import { rankSocialFeed } from "./social-feed-ranking.ts";

export type VideoFeedItem = {
  id: string; url: string; title: string; labels: string[]; published: string;
  author: string; authorUrl: string; video?: string; image?: string;
};

export type VideoFeedPreferences = {
  mode: "for-you" | "following" | "latest";
  followedAuthors?: string[];
  followedTopics?: string[];
  watchedAuthors?: string[];
  mutedAuthors?: string[];
  mutedTopics?: string[];
  notInterestedIds?: string[];
  watchedAuthorCounts?: Record<string, number>;
  likes?: Record<string, number>;
  reposts?: Record<string, number>;
  now?: number;
};

/** Rank the shared public video inventory while preserving a predictable Latest tab. */
export function rankVideoFeed<T extends VideoFeedItem>(items: T[], preferences: VideoFeedPreferences): T[] {
  const following = new Set((preferences.followedAuthors || []).map(value => value.trim().toLocaleLowerCase()));
  const eligible = items.filter(item => preferences.mode !== "following" || following.has((item.authorUrl || "").trim().toLocaleLowerCase()));
  if (preferences.mode === "latest") {
    return [...eligible].sort((a, b) => (Date.parse(b.published || "") || 0) - (Date.parse(a.published || "") || 0));
  }
  const ranked = rankSocialFeed(eligible.map(item => ({
    // rankSocialFeed reads sourceKey from the rankable item itself. Keep the
    // source label on the returned item too, so provider diversity caps apply.
    item: {
      ...item,
      sourceKey: item.labels?.some(label => label.trim().replace(/^#/, "").toLocaleLowerCase() === "youtube") ? "youtube" : "blogger",
    },
    id: item.id,
    title: item.title,
    sourceKey: item.labels?.some(label => label.trim().replace(/^#/, "").toLocaleLowerCase() === "youtube") ? "youtube" : "blogger",
    canonicalUrl: item.url,
    labels: (item.labels || []).filter(label => label.trim().replace(/^#/, "").toLocaleLowerCase() !== "youtube"),
    published: item.published,
    authorKey: item.authorUrl || item.author,
    mediaType: "video" as const,
    likes: preferences.likes?.[item.url] || 0,
    reposts: preferences.reposts?.[item.url] || 0,
  })), {
    now: preferences.now,
    followedAuthors: preferences.followedAuthors,
    followedTopics: preferences.followedTopics,
    watchedAuthors: preferences.watchedAuthors,
    mutedAuthors: preferences.mutedAuthors,
    mutedTopics: preferences.mutedTopics,
    notInterestedIds: preferences.notInterestedIds,
    preferredMedia: ["video"],
    recentAuthorCounts: preferences.watchedAuthorCounts,
    maxPerAuthor: 2,
    maxPerTopic: 4,
    maxPerSource: 35,
    deduplicateNearDuplicates: true,
  });
  const rankedItems = ranked.map(entry => entry.item);
  const sources = new Map<string, Array<{ item: T; index: number }>>();
  for (const [index, item] of rankedItems.entries()) {
    const source = item.labels?.some(label => label.trim().replace(/^#/, "").toLocaleLowerCase() === "youtube") ? "youtube" : "blogger";
    const bucket = sources.get(source) || [];
    bucket.push({ item, index });
    sources.set(source, bucket);
  }
  // Preserve the complete inventory, but make the first 70 cards a balanced
  // cross-provider page. Deferred items remain available after that page.
  if (sources.size < 2) return rankedItems;
  const sourceOrder = [...sources.keys()];
  const firstPage: T[] = [];
  const selected = new Set<number>();
  for (let round = 0; round < 35; round++) {
    for (const source of sourceOrder) {
      const candidate = sources.get(source)?.[round];
      if (candidate && firstPage.length < 70) {
        firstPage.push(candidate.item);
        selected.add(candidate.index);
      }
    }
  }
  return [...firstPage, ...rankedItems.filter((_, index) => !selected.has(index))];
}

/** Rank topic chips by breadth, freshness and creator diversity, not feed arrival order. */
export function rankDiscoveryTopics<T extends Pick<VideoFeedItem, "labels" | "published" | "authorUrl">>(items: T[], now = Date.now(), limit = 12): string[] {
  const topics = new Map<string, { label: string; count: number; recent: number; creators: Set<string>; latest: number }>();
  for (const item of items) {
    const published = Date.parse(item.published || "");
    const ageHours = Number.isFinite(published) ? Math.max(0, (now - published) / 3_600_000) : Infinity;
    for (const raw of item.labels || []) {
      const label = raw.replace(/^#+/, "").trim().replace(/\s+/g, " ");
      const key = label.normalize("NFKC").toLocaleLowerCase();
      if (!key || key.length > 48) continue;
      const current = topics.get(key) || { label, count: 0, recent: 0, creators: new Set<string>(), latest: 0 };
      current.count++;
      if (ageHours <= 72) current.recent++;
      if (item.authorUrl) current.creators.add(item.authorUrl);
      if (Number.isFinite(published)) current.latest = Math.max(current.latest, published);
      topics.set(key, current);
    }
  }
  return [...topics.values()]
    .sort((a, b) => b.recent - a.recent || b.creators.size - a.creators.size || b.count - a.count || b.latest - a.latest || a.label.localeCompare(b.label))
    .slice(0, Math.max(0, Math.min(24, Math.floor(limit))))
    .map(item => item.label);
}

/** Backwards-compatible name for the Reels topic rail. */
export const rankVideoTopics = rankDiscoveryTopics;
