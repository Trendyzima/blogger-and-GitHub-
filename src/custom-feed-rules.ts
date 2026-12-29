export type CustomFeedRules = {
  includeTopics?: string[];
  includeKeywords?: string[];
  excludeKeywords?: string[];
  excludeTopics?: string[];
  includeAuthors?: string[];
  excludeAuthors?: string[];
  mediaTypes?: Array<"text" | "image" | "video">;
  mediaOnly?: boolean;
  sort?: "latest" | "engagement" | "relevance";
};

type FeedPostLike = {
  title?: string;
  labels?: string[];
  authorUrl?: string;
  actorUrl?: string;
  html?: string;
  content?: string;
  video?: unknown;
  image?: unknown;
  images?: unknown[];
  attachments?: Array<{type?: string; mediaType?: string}>;
};

const clean = (value: unknown) => typeof value === "string"
  ? value.normalize("NFKC").trim().toLocaleLowerCase()
  : "";
const topic = (value: string) => clean(value.replace(/^#/, "")).replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const list = (value: unknown): string[] => Array.isArray(value)
  ? Array.from(new Set(value.filter((item): item is string => typeof item === "string").map(item => item.trim()).filter(Boolean)))
  : [];

function postMediaType(post: FeedPostLike): "text" | "image" | "video" {
  if (post.video || post.attachments?.some(item => /video/i.test(item.type || item.mediaType || ""))) return "video";
  if (post.image || (Array.isArray(post.images) && post.images.length) || post.attachments?.some(item => /image/i.test(item.type || item.mediaType || ""))) return "image";
  return "text";
}

/** Apply creator-authored feed rules after privacy eligibility, before ranking. */
export function matchesCustomFeedRules(post: FeedPostLike, rawRules: CustomFeedRules = {}): boolean {
  const labels = list(post.labels).map(topic).filter(Boolean);
  const body = topic([post.title, post.html, post.content, ...labels].filter(Boolean).join(" "));
  const includeTopics = list(rawRules.includeTopics).map(topic).filter(Boolean);
  const excludeTopics = list(rawRules.excludeTopics).map(topic).filter(Boolean);
  const includeKeywords = list(rawRules.includeKeywords).map(topic).filter(Boolean);
  const excludeKeywords = list(rawRules.excludeKeywords).map(topic).filter(Boolean);
  const author = clean(post.authorUrl || post.actorUrl || "");
  const includeAuthors = list(rawRules.includeAuthors).map(clean);
  const excludeAuthors = list(rawRules.excludeAuthors).map(clean);
  const containsPhrase = (phrase: string) => (" " + body + " ").includes(" " + phrase + " ");
  const media = postMediaType(post);
  const mediaTypes = list(rawRules.mediaTypes).filter((item): item is "text" | "image" | "video" => item === "text" || item === "image" || item === "video");

  if (includeTopics.length && !includeTopics.some(item => labels.includes(item) || containsPhrase(item))) return false;
  if (excludeTopics.some(item => labels.includes(item) || body.includes(item))) return false;
  if (includeKeywords.length && !includeKeywords.some(containsPhrase)) return false;
  if (excludeKeywords.some(containsPhrase)) return false;
  if (includeAuthors.length && !includeAuthors.includes(author)) return false;
  if (excludeAuthors.includes(author)) return false;
  if (rawRules.mediaOnly === true && media === "text") return false;
  if (mediaTypes.length && !mediaTypes.includes(media)) return false;
  return true;
}

export function filterCustomFeedPosts<T extends {post: FeedPostLike}>(
  entries: T[],
  rules: CustomFeedRules = {},
): T[] {
  return entries.filter(entry => matchesCustomFeedRules(entry.post, rules));
}
