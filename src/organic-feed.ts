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
  attachments?: Array<{ type:string; mediaType:string; name?:string; url:string; sourceUrl?:string; storage?:string; importRequired?:boolean; importStatus?:string }>;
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
 * Interleave canonical Blogger posts with attributed public Fediverse posts.
 * The 2:1 source pattern rotates on each two-minute active refresh window, so
 * visible clients see a stable ordering briefly and a fresh source mix on refresh.
 */
export function mixCommunityFeed(
  bloggerPosts: SocialPost[],
  federatedPosts: FederatedDiscoveryPost[],
  mixWindow: number,
): CommunityFeedEntry[] {
  const blogger = [...bloggerPosts];
  const seenUrls = new Set(blogger.map((post) => post.url));
  const federated = federatedPosts
    .filter((post) => {
      if (!post || !post.title?.trim() || !isHttpsUrl(post.url) || seenUrls.has(post.url)) return false;
      seenUrls.add(post.url);
      return true;
    })
    .sort((a, b) =>
      Number(b.personalized) - Number(a.personalized) ||
      publishedAt(b.published) - publishedAt(a.published) ||
      a.url.localeCompare(b.url)
    );

  const patterns: Array<Array<"blogger" | "federation">> = [
    ["blogger", "blogger", "federation"],
    ["blogger", "federation", "blogger"],
    ["federation", "blogger", "blogger"],
  ];
  const pattern = patterns[((mixWindow % patterns.length) + patterns.length) % patterns.length];
  const result: CommunityFeedEntry[] = [];
  let bloggerIndex = 0;
  let federatedIndex = 0;
  let position = 0;

  while (bloggerIndex < blogger.length || federatedIndex < federated.length) {
    const preferred = pattern[position % pattern.length];
    if (preferred === "blogger" && bloggerIndex < blogger.length) {
      result.push({ source: "blogger", post: blogger[bloggerIndex++] });
    } else if (preferred === "federation" && federatedIndex < federated.length) {
      result.push({ source: "federation", post: federated[federatedIndex++] });
    } else if (bloggerIndex < blogger.length) {
      result.push({ source: "blogger", post: blogger[bloggerIndex++] });
    } else {
      result.push({ source: "federation", post: federated[federatedIndex++] });
    }
    position += 1;
  }

  return result;
}

/** Strict newest-first ordering for Following; no source interleaving or popularity ranking. */
export function sortCommunityFeedChronologically(entries: CommunityFeedEntry[]): CommunityFeedEntry[] {
  return [...entries].sort((a, b) => {
    const delta = publishedAt(b.post.published) - publishedAt(a.post.published);
    if (delta !== 0) return delta;
    return a.post.url.localeCompare(b.post.url);
  });
}
