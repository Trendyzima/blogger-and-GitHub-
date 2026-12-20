export type SocialFeedRankable = {
  id: string;
  title: string;
  sourceKey?: string;
  labels?: string[];
  /** Gemini-derived public-content subjects; used only as weak affinity evidence. */
  aiTopics?: string[];
  published?: string;
  authorKey?: string;
  personalized?: boolean;
  likes?: number;
  reposts?: number;
  replies?: number;
  /** Distinct visible participants in this post’s public conversation. */
  uniqueParticipants?: number;
  /** Replies created in the last 24 hours, from the live engagement aggregate. */
  recentReplies?: number;
  mediaType?: "image" | "video" | "text";
  /** Canonical source URL, used to collapse the same object arriving through multiple paths. */
  canonicalUrl?: string;
};

export type SocialFeedRankingOptions = {
  followedAuthors?: string[];
  prioritizedAuthors?: string[];
  savedAuthors?: string[];
  savedTopics?: string[];
  /** Explicit, member-provided coarse location terms; never inferred from GPS. */
  localTopics?: string[];
  followedTopics?: string[];
  now?: number;
  readAuthors?: string[];
  watchedAuthors?: string[];
  engagedTopics?: string[];
  mutedAuthors?: string[];
  mutedTopics?: string[];
  notInterestedIds?: string[];
  preferredMedia?: Array<"image" | "video" | "text">;
  recentlySeenIds?: string[];
  recentAuthorCounts?: Record<string, number>;
  recentTopicCounts?: Record<string, number>;
  maxPerAuthor?: number;
  maxPerTopic?: number;
  maxPerSource?: number;
  deduplicateNearDuplicates?: boolean;
  nearDuplicateThreshold?: number;
};

const normalize = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase();
const normalizeTopic = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");


const duplicateStopWords = new Set(["a","an","and","are","as","at","be","by","for","from","in","is","it","of","on","or","the","to","was","were","with"]);
function duplicateTokens(value: string): string[] {
  return Array.from(new Set(normalizeTopic(value).split(" ").filter(token => token.length > 1 && !duplicateStopWords.has(token))));
}
function tokenSimilarity(left: string[], right: string[]): number {
  if (!left.length || !right.length) return 0;
  const rightSet = new Set(right);
  const intersection = left.filter(token => rightSet.has(token)).length;
  return intersection / (left.length + right.length - intersection);
}
function normalizedCanonicalUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "";
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) if (/^(utm_|fbclid$|gclid$|ref$)/i.test(key)) url.searchParams.delete(key);
    return url.toString().replace(/\/$/, "");
  } catch { return ""; }
}
function isNearDuplicate(candidate: { item: SocialFeedRankable; author: string; labels: string[]; tokens: string[] }, previous: { item: SocialFeedRankable; author: string; labels: string[]; tokens: string[] }, threshold: number): boolean {
  const a = candidate.tokens, b = previous.tokens;
  if (a.length < 4 || b.length < 4) return false;
  const similarity = tokenSimilarity(a, b);
  if (similarity < threshold) return false;
  const sameAuthor = !!candidate.author && candidate.author === previous.author;
  const sameSource = (candidate.item.sourceKey || "default") === (previous.item.sourceKey || "default");
  const leftLabels = new Set(candidate.labels), rightLabels = new Set(previous.labels);
  const sharedLabels = Array.from(leftLabels).filter(label => rightLabels.has(label)).length;
  const labelOverlap = leftLabels.size && rightLabels.size ? sharedLabels / Math.max(leftLabels.size, rightLabels.size) : 0;
  return sameAuthor || (!sameSource && similarity >= Math.max(0.94, threshold) && labelOverlap >= 0.5);
}

/**
 * Transparent, bounded ranking for the public For You timeline, with optional account-level signals.
 * It uses only visible post metadata, explicit follows/topics and real engagement
 * counts already loaded by Testagram. It never invents engagement or changes Following.
 */
export function rankSocialFeed<T extends SocialFeedRankable>(
  items: T[],
  options: SocialFeedRankingOptions = {},
): T[] {
  const now = options.now ?? Date.now();
  const authors = new Set((options.followedAuthors || []).map(normalize));
  const prioritizedAuthors = new Set((options.prioritizedAuthors || []).map(normalize));
  const savedAuthors = new Set((options.savedAuthors || []).map(normalize));
  const savedTopics = new Set((options.savedTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))));
  const localTopics = new Set((options.localTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))).filter(Boolean));
  const topics = new Set((options.followedTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))));
  const readAuthors = new Set((options.readAuthors || []).map(normalize));
  const watchedAuthors = new Set((options.watchedAuthors || []).map(normalize));
  const engagedTopics = new Set((options.engagedTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))));
  const mutedAuthors = new Set((options.mutedAuthors || []).map(normalize));
  const mutedTopics = new Set((options.mutedTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))).filter(Boolean));
  const notInterested = new Set(options.notInterestedIds || []);
  const preferredMedia = new Set(options.preferredMedia || []);
  const recentlySeen = new Set(options.recentlySeenIds || []);
  const recentAuthorCounts = options.recentAuthorCounts || {};
  const recentTopicCounts = options.recentTopicCounts || {};
  const maxPerAuthor = Math.max(1, Math.min(5, options.maxPerAuthor ?? 2));
  const maxPerTopic = Math.max(1, Math.min(8, options.maxPerTopic ?? 4));
  const maxPerSource = options.maxPerSource === undefined ? Number.POSITIVE_INFINITY : Math.max(1, Math.min(10, options.maxPerSource));

  const scored = items.map((item, index) => {
    const published = Date.parse(item.published || "");
    const ageHours = Number.isFinite(published) ? Math.max(0, (now - published) / 3_600_000) : 168;
    const recency = 2.4 * Math.exp(-ageHours / 72);
    const author = normalize(item.authorKey || "");
    const labels = (item.labels || []).map((label) => normalizeTopic(label.replace(/^#/, ""))).filter(Boolean);
    const aiTopics = (item.aiTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))).filter(Boolean);
    const normalizedTitle = " " + normalizeTopic(item.title || "") + " ";
    const matchesMutedTopic = Array.from(mutedTopics).some((topic) => labels.includes(topic) || aiTopics.includes(topic) || normalizedTitle.includes(" " + topic + " "));
    const authorAffinity = item.authorKey && authors.has(author) ? 3.2 : 0;
    const creatorPriorityAffinity = item.authorKey && prioritizedAuthors.has(author) ? 2.4 : 0;
    const savedAuthorAffinity = item.authorKey && savedAuthors.has(author) ? 0.9 : 0;
    const topicMatches = labels.filter((label) => topics.has(label)).length;
    const topicAffinity = Math.min(3, topicMatches * 1.35);
    const savedTopicAffinity = Math.min(1.2, labels.filter((label) => savedTopics.has(label)).length * 0.4);
    const localTopicAffinity = Math.min(0.75, labels.filter((label) => localTopics.has(label)).length * 0.4);
    const aiTopicMatches = aiTopics.filter((topic) => topics.has(topic)).length;
    const aiTopicAffinity = Math.min(1.1, aiTopicMatches * 0.55);
    const readingAffinity = readAuthors.has(author) ? 0.45 : 0;
    const watchAffinity = watchedAuthors.has(author) ? 1.1 : 0;
    const engagedTopicAffinity = Math.min(1.8, labels.filter((label) => engagedTopics.has(label)).length * 0.6);
    const aiEngagedTopicAffinity = Math.min(0.7, aiTopics.filter((topic) => engagedTopics.has(topic)).length * 0.35);
    const mediaAffinity = item.mediaType && preferredMedia.has(item.mediaType) ? 0.65 : 0;
    const networkAffinity = item.personalized ? 1.8 : 0;
    const exposurePenalty = (recentlySeen.has(item.id) ? 2.2 : 0) + Math.min(2.4, Math.max(0, Number(recentAuthorCounts[author] || 0)) * 0.45) + Math.min(1.8, labels.reduce((sum, label) => sum + Math.min(0.6, Math.max(0, Number(recentTopicCounts[label] || 0)) * 0.18), 0));
    const realEngagement = Math.min(1.6, 0.22 * Math.log1p(Math.max(0, Number(item.likes || 0)) * 2 + Math.max(0, Number(item.reposts || 0)) * 3));
    // Recent conversation growth and distinct voices are useful discovery signals,
    // but their combined contribution is deliberately capped below explicit follows.
    // Discovery opportunity is inversely related to recent exposure, not creator size,
    // follower count or provider. It is deliberately small and fades quickly as a
    // creator receives impressions, so it opens doors without becoming a quota.
    const creatorExposure = author ? Math.max(0, Number(recentAuthorCounts[author] || 0)) : 0;
    const creatorDiscovery = author ? 0.85 / (1 + creatorExposure * 0.8) : 0;
    // Conversation quality rewards distinct voices more than raw reply volume.
    // This limits the advantage of reply spam or one-sided engagement spikes.
    const conversationQuality = Math.min(0.95,
      0.30 * Math.log1p(Math.max(0, Number(item.uniqueParticipants || 0))) +
      0.08 * Math.log1p(Math.max(0, Number(item.recentReplies || 0))) +
      0.025 * Math.log1p(Math.max(0, Number(item.replies || 0)))
    );
    const excluded = notInterested.has(item.id) || mutedAuthors.has(author) || matchesMutedTopic;
    return { item, index, sourceKey: item.sourceKey || "default", published: Number.isFinite(published) ? published : 0, score: recency + authorAffinity + creatorPriorityAffinity + savedAuthorAffinity + topicAffinity + savedTopicAffinity + localTopicAffinity + aiTopicAffinity + readingAffinity + watchAffinity + engagedTopicAffinity + aiEngagedTopicAffinity + mediaAffinity + networkAffinity + realEngagement + creatorDiscovery + conversationQuality - exposurePenalty, excluded, labels: Array.from(new Set([...labels, ...aiTopics])), author, canonicalUrl: normalizedCanonicalUrl(item.canonicalUrl || ""), tokens: duplicateTokens(item.title || "") };
  }).filter((entry) => !entry.excluded);
  // Sort by relevance first so the strongest representative survives each
  // duplicate cluster, then calculate fresh inventory after duplicate removal.
  scored.sort((a, b) => b.score - a.score || b.published - a.published || a.index - b.index);

  // Canonical URL lookup is O(1). Near-duplicate comparisons are restricted to
  // candidates sharing an author or at least one topic label. Those are the only
  // candidates that can satisfy isNearDuplicate's author/label requirements.
  // This avoids comparing every item with every previously retained item.
  const threshold = Math.max(0.75, Math.min(1, options.nearDuplicateThreshold ?? 0.88));
  const deduplicated: typeof scored = [];
  const canonicalUrls = new Set<string>();
  const byAuthor = new Map<string, typeof scored>();
  const byLabel = new Map<string, typeof scored>();
  for (const entry of scored) {
    if (entry.canonicalUrl && canonicalUrls.has(entry.canonicalUrl)) continue;
    const candidate = { item: entry.item, author: entry.author, labels: entry.labels, tokens: entry.tokens };
    const possibleDuplicates = new Set<(typeof scored)[number]>();
    if (entry.author) {
      for (const previous of byAuthor.get(entry.author) || []) possibleDuplicates.add(previous);
    }
    if (options.deduplicateNearDuplicates !== false && entry.labels.length) {
      for (const label of entry.labels) {
        for (const previous of byLabel.get(label) || []) {
          if (previous.sourceKey !== entry.sourceKey) possibleDuplicates.add(previous);
        }
      }
    }
    let duplicate = false;
    if (options.deduplicateNearDuplicates !== false) {
      for (const previous of possibleDuplicates) {
        if (isNearDuplicate(candidate, { item: previous.item, author: previous.author, labels: previous.labels, tokens: previous.tokens }, threshold)) {
          duplicate = true;
          break;
        }
      }
    }
    if (duplicate) continue;
    if (entry.canonicalUrl) canonicalUrls.add(entry.canonicalUrl);
    deduplicated.push(entry);
    if (entry.author) {
      const bucket = byAuthor.get(entry.author) || [];
      bucket.push(entry);
      byAuthor.set(entry.author, bucket);
    }
    for (const label of entry.labels) {
      const bucket = byLabel.get(label) || [];
      bucket.push(entry);
      byLabel.set(label, bucket);
    }
  }

  const freshInventory = deduplicated.filter((entry) => !recentlySeen.has(entry.item.id)).length;
  const prioritizeFresh = freshInventory >= Math.min(8, deduplicated.length);
  if (prioritizeFresh) {
    deduplicated.sort((a, b) =>
      Number(recentlySeen.has(a.item.id)) - Number(recentlySeen.has(b.item.id)) ||
      b.score - a.score || b.published - a.published || a.index - b.index
    );
  }

  const authorCounts = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const deferred: typeof deduplicated = [];
  const selected: typeof deduplicated = [];
  for (const entry of deduplicated) {
    const authorCount = entry.author ? authorCounts.get(entry.author) || 0 : 0;
    const topicCount = entry.labels.length ? Math.max(...entry.labels.map((label) => topicCounts.get(label) || 0)) : 0;
    const sourceCount = sourceCounts.get(entry.sourceKey) || 0;
    if ((entry.author && authorCount >= maxPerAuthor) || (entry.labels.length && topicCount >= maxPerTopic) || sourceCount >= maxPerSource) { deferred.push(entry); continue; }
    selected.push(entry);
    if (entry.author) authorCounts.set(entry.author, authorCount + 1);
    sourceCounts.set(entry.sourceKey, sourceCount + 1);
    for (const label of entry.labels) topicCounts.set(label, (topicCounts.get(label) || 0) + 1);
  }
  return [...selected, ...deferred].map(({ item }) => item);
}

/** Explain the strongest observable reasons for a For You placement. */
export function explainSocialFeedItem<T extends SocialFeedRankable>(
  item: T,
  options: SocialFeedRankingOptions = {},
): string[] {
  const authors = new Set((options.followedAuthors || []).map(normalize));
  const prioritizedAuthors = new Set((options.prioritizedAuthors || []).map(normalize));
  const savedAuthors = new Set((options.savedAuthors || []).map(normalize));
  const savedTopics = new Set((options.savedTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))));
  const localTopics = new Set((options.localTopics || []).map((topic) => normalizeTopic(topic.replace(/^#/, ""))).filter(Boolean));
  const topics = new Set((options.followedTopics || []).map((topic) => normalize(topic.replace(/^#/, ""))));
  const reasons: string[] = [];
  const readAuthors = new Set((options.readAuthors || []).map(normalize));
  const watchedAuthors = new Set((options.watchedAuthors || []).map(normalize));
  const preferredMedia = new Set(options.preferredMedia || []);
  if (item.authorKey && authors.has(normalize(item.authorKey))) {
    reasons.push("You follow this creator.");
  }
  if (item.authorKey && prioritizedAuthors.has(normalize(item.authorKey))) {
    reasons.push("You chose to prioritize this creator.");
  }
  if (item.authorKey && savedAuthors.has(normalize(item.authorKey))) {
    reasons.push("You have saved posts from this creator.");
  }
  if ((item.labels || []).some(label => savedTopics.has(normalizeTopic(label.replace(/^#/, ""))))) {
    reasons.push("Matches topics from posts you have saved.");
  }
  if ((item.labels || []).some(label => localTopics.has(normalizeTopic(label.replace(/^#/, ""))))) {
    reasons.push("Matches a place in your explicitly provided profile location.");
  }
  if (item.authorKey && readAuthors.has(normalize(item.authorKey))) {
    reasons.push("You have spent time reading this creator’s posts recently.");
  }
  if (item.authorKey && watchedAuthors.has(normalize(item.authorKey))) {
    reasons.push("You recently watched videos from this creator.");
  }
  if (item.mediaType && preferredMedia.has(item.mediaType)) {
    reasons.push("Matches media formats you prefer.");
  }
  const matchedTopics = Array.from(new Set((item.labels || [])
    .filter((label) => topics.has(normalize(label.replace(/^#/, ""))))
    .map((label) => label.replace(/^#/, ""))));
  if (matchedTopics.length) {
    reasons.push("Matches topics you follow: " + matchedTopics.slice(0, 3).map((topic) => "#" + topic).join(", ") + ".");
  }
  const matchedAiTopics = Array.from(new Set((item.aiTopics || [])
    .filter((topic) => topics.has(normalize(topic.replace(/^#/, ""))))
    .map((topic) => topic.replace(/^#/, ""))));
  if (matchedAiTopics.length) {
    reasons.push("Gemini found related subjects that match your followed topics: " + matchedAiTopics.slice(0, 3).map((topic) => "#" + topic).join(", ") + ".");
  }
  const engaged = new Set((options.engagedTopics || []).map((topic) => normalize(topic.replace(/^#/, ""))));
  const matchedReadingTopics = Array.from(new Set((item.aiTopics || [])
    .filter((topic) => engaged.has(normalize(topic.replace(/^#/, ""))))
    .map((topic) => topic.replace(/^#/, ""))));
  if (matchedReadingTopics.length) {
    reasons.push("Gemini connected this post to subjects you have spent time reading: " + matchedReadingTopics.slice(0, 3).map((topic) => "#" + topic).join(", ") + ".");
  }
  if (item.personalized) {
    reasons.push("This public Fediverse post is from your followed network.");
  }
  const published = Date.parse(item.published || "");
  const ageHours = Number.isFinite(published)
    ? Math.max(0, ((options.now ?? Date.now()) - published) / 3_600_000)
    : Number.POSITIVE_INFINITY;
  if (ageHours <= 48) reasons.push("Recently published.");
  const engagement = Math.max(0, Number(item.likes || 0))
    + Math.max(0, Number(item.reposts || 0))
    + Math.max(0, Number(item.replies || 0));
  if (engagement > 0) reasons.push("Real likes and reposts contributed modestly to relevance.");
  if (Number(item.recentReplies || 0) > 0 || Number(item.uniqueParticipants || 0) > 0) reasons.push("Recent conversation activity and distinct public participants contributed a small, capped discovery signal.");
  if (!reasons.length) reasons.push("A recent public post from the wider community.");
  return reasons;
}


export type FeedResurfaceOptions = {
  window: number;
  afterHours?: number;
  every?: number;
  maxItems?: number;
  excludeIds?: string[];
};

/** Preserve the fresh lead and rotate a small set of worthwhile older posts below it. */
export function interleaveResurfacedFeed<T extends SocialFeedRankable>(
  items: T[],
  options: FeedResurfaceOptions,
): T[] {
  const afterHours = Math.max(12, Math.min(24 * 30, options.afterHours ?? 24));
  const every = Math.max(4, Math.min(20, Math.floor(options.every ?? 6)));
  const maxItems = Math.max(0, Math.min(20, Math.floor(options.maxItems ?? 8)));
  if (items.length <= every || maxItems === 0) return items;
  const now = Date.now();
  const fresh: T[] = [];
  const candidates: T[] = [];
  const excluded = new Set(options.excludeIds || []);
  for (const item of items) {
    if (excluded.has(item.id)) { fresh.push(item); continue; }
    const published = Date.parse(item.published || "");
    const ageHours = Number.isFinite(published) && published > 0 ? Math.max(0, (now - published) / 3_600_000) : 0;
    const quality = Math.max(0, Number(item.likes || 0)) + Math.max(0, Number(item.reposts || 0)) * 2 + Math.max(0, Number(item.replies || 0)) * 2;
    if (ageHours >= afterHours && ageHours <= 24 * 30 && quality > 0) candidates.push(item);
    else fresh.push(item);
  }
  if (!candidates.length) return items;
  const offset = Math.abs(Math.floor(options.window)) % candidates.length;
  const rotated = [...candidates.slice(offset), ...candidates.slice(0, offset)].slice(0, maxItems);
  const result: T[] = [];
  let freshIndex = 0, resurfacedIndex = 0;
  while (freshIndex < fresh.length || resurfacedIndex < rotated.length) {
    const slots = result.length < every ? every - result.length : every - 1;
    for (let i = 0; i < slots && freshIndex < fresh.length; i++) result.push(fresh[freshIndex++]);
    if (resurfacedIndex < rotated.length) result.push(rotated[resurfacedIndex++]);
  }
  return result;
}
