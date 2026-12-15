import { rankSocialFeed } from "./social-feed-ranking.ts";

export type VideoFeedItem = {
  id: string; url: string; title: string; labels: string[]; published: string;
  author: string; authorUrl: string; video?: string; image?: string; provider?: "blogger" | "youtube" | "testagram";
};

function videoProvider(item: VideoFeedItem): "blogger" | "youtube" | "testagram" {
  if (item.provider) return item.provider;
  return youtubeVideoId(item.url) ? "youtube" : "blogger";
}

function youtubeVideoId(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be"].includes(host)) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const id = host === "youtu.be" ? parts[0] : url.pathname === "/watch" ? url.searchParams.get("v") : parts.length > 1 && ["embed", "shorts", "live"].includes(parts[0]) ? parts[1] : "";
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

/** Collapse the same YouTube asset when it arrives both as a Blogger post and as a connected-channel source. */
function deduplicateYouTubeVideos<T extends VideoFeedItem>(items: T[]): T[] {
  const result: T[] = [];
  const indexes = new Map<string, number>();
  for (const item of items) {
    const videoId = youtubeVideoId(item.video) || (videoProvider(item) === "youtube" ? youtubeVideoId(item.url) : null);
    if (!videoId) { result.push(item); continue; }
    const index = indexes.get(videoId);
    if (index === undefined) {
      indexes.set(videoId, result.length);
      result.push(item);
      continue;
    }
    const previous = result[index];
    const sameCreator = (previous.authorUrl || "").trim().toLocaleLowerCase() === (item.authorUrl || "").trim().toLocaleLowerCase();
    const previousProvider = videoProvider(previous), nextProvider = videoProvider(item);
    if ((sameCreator && previousProvider !== "blogger" && nextProvider === "blogger") ||
        (!sameCreator && previousProvider !== "youtube" && nextProvider === "youtube")) result[index] = item;
  }
  return result;
}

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

/** Keep Blogger as the dominant source while retaining a smaller YouTube discovery lane. */
function prioritizeBloggerVideos<T extends VideoFeedItem>(items:T[],limit=70):T[]{
  const blogger=items.filter(item=>videoProvider(item)==="blogger");
  const other=items.filter(item=>videoProvider(item)!=="blogger");
  if(!blogger.length||!other.length)return items;
  const first:T[]=[],selected=new Set<T>();
  let bloggerIndex=0,otherIndex=0;
  while(first.length<Math.min(limit,items.length)&&(bloggerIndex<blogger.length||otherIndex<other.length)){
    for(let slot=0;slot<4&&bloggerIndex<blogger.length&&first.length<limit;slot++){
      const item=blogger[bloggerIndex++];first.push(item);selected.add(item);
    }
    if(otherIndex<other.length&&first.length<limit){
      const item=other[otherIndex++];first.push(item);selected.add(item);
    }
  }
  return [...first,...items.filter(item=>!selected.has(item))];
}

/** Rank the shared public video inventory while preserving a predictable Latest tab. */
export function rankVideoFeed<T extends VideoFeedItem>(items: T[], preferences: VideoFeedPreferences): T[] {
  const following = new Set((preferences.followedAuthors || []).map(value => value.trim().toLocaleLowerCase()));
  const followedItems = items.filter(item => preferences.mode !== "following" || following.has((item.authorUrl || "").trim().toLocaleLowerCase()));
  const eligible = deduplicateYouTubeVideos(followedItems);
  if (preferences.mode === "latest") {
    return prioritizeBloggerVideos([...eligible].sort((a, b) => (Date.parse(b.published || "") || 0) - (Date.parse(a.published || "") || 0)));
  }
  const ranked = rankSocialFeed(eligible.map(item => ({
    // rankSocialFeed reads sourceKey from the rankable item itself. Keep the
    // source label on the returned item too, so provider diversity caps apply.
    item: {
      ...item,
      sourceKey: videoProvider(item),
    },
    id: item.id,
    title: item.title,
    sourceKey: videoProvider(item),
    canonicalUrl: item.url,
    labels: videoProvider(item) === "youtube" ? (item.labels || []).filter(label => label.trim().replace(/^#/, "").toLocaleLowerCase() !== "youtube") : (item.labels || []),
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
  // Blogger is the primary creator publishing surface: show four Blogger uploads
  // for each secondary-provider item, then continue with every remaining source item.
  return prioritizeBloggerVideos(rankedItems);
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
