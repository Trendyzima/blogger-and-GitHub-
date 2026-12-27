import type { SocialPost } from "./blogger";

export type FederatedDiscoveryPost = {
  title: string;
  labels: string[];
  published: string;
  personalized: boolean;
  source: "federation";
  actorUrl: string;
  avatarUrl?: string;
  author: string;
  handle: string;
  url: string;
  objectId?: string;
  likes?: number;
  replies?: number;
  reposts?: number;
  liked?: boolean;
  boosted?: boolean;
  attachments?: Array<{ type:string; mediaType:string; name?:string; url:string; sourceUrl?:string; width?:number; height?:number; blurhash?:string; storage?:string; storagePolicy?:string; importRequired?:boolean; canImportOnRequest?:boolean; importStatus?:string }>;
};

export type CommunityFeedEntry =
  | { source: "blogger"; post: SocialPost }
  | { source: "federation"; post: FederatedDiscoveryPost };

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function publishedAt(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Build one social timeline from all eligible publishers.
 *
 * Blogger and ActivityPub are delivery/identity providers, not feed categories.
 * Never reserve slots or apply a fixed provider ratio. Merge every candidate
 * by publication time; the social ranking layer can then rank the unified pool.
 * mixWindow remains for caller compatibility and intentionally has no effect.
 */
export function mixCommunityFeed(
  bloggerPosts: SocialPost[],
  federatedPosts: FederatedDiscoveryPost[],
  _mixWindow: number,
): CommunityFeedEntry[] {
  const seenUrls = new Set<string>();
  const entries: CommunityFeedEntry[] = [];
  for (const post of bloggerPosts) {
    if (!post?.url || seenUrls.has(post.url)) continue;
    seenUrls.add(post.url);
    entries.push({ source: "blogger", post });
  }
  for (const post of federatedPosts) {
    if (!post || !post.title?.trim() || !isHttpsUrl(post.url) || seenUrls.has(post.url)) continue;
    seenUrls.add(post.url);
    entries.push({ source: "federation", post });
  }
  return sortCommunityFeedChronologically(entries);
}

/** Strict newest-first ordering for Following; no source interleaving or popularity ranking. */
export function sortCommunityFeedChronologically(entries: CommunityFeedEntry[]): CommunityFeedEntry[] {
  return [...entries].sort((a, b) => {
    const delta = publishedAt(b.post.published) - publishedAt(a.post.published);
    if (delta !== 0) return delta;
    return a.post.url.localeCompare(b.post.url);
  });
}
