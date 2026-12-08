export type SocialFeedRankable = {
  id: string;
  title: string;
  labels?: string[];
  published?: string;
  authorKey?: string;
  personalized?: boolean;
  likes?: number;
  reposts?: number;
  replies?: number;
};

export type SocialFeedRankingOptions = {
  followedAuthors?: string[];
  followedTopics?: string[];
  now?: number;
};

const normalize = (value: string) => value.normalize("NFKC").trim().toLocaleLowerCase();

/**
 * Transparent, bounded ranking for the signed-in For You timeline.
 * It uses only visible post metadata, explicit follows/topics and real engagement
 * counts already loaded by Testagram. It never invents engagement or changes Following.
 */
export function rankSocialFeed<T extends SocialFeedRankable>(
  items: T[],
  options: SocialFeedRankingOptions = {},
): T[] {
  const now = options.now ?? Date.now();
  const authors = new Set((options.followedAuthors || []).map(normalize));
  const topics = new Set((options.followedTopics || []).map((topic) => normalize(topic.replace(/^#/, ""))));

  return items.map((item, index) => {
    const published = Date.parse(item.published || "");
    const ageHours = Number.isFinite(published) ? Math.max(0, (now - published) / 3_600_000) : 168;
    const recency = 2.4 * Math.exp(-ageHours / 72);
    const authorAffinity = item.authorKey && authors.has(normalize(item.authorKey)) ? 3.2 : 0;
    const topicMatches = (item.labels || []).reduce((count, label) => {
      return count + (topics.has(normalize(label.replace(/^#/, ""))) ? 1 : 0);
    }, 0);
    const topicAffinity = Math.min(3, topicMatches * 1.35);
    const networkAffinity = item.personalized ? 1.8 : 0;
    const realEngagement = Math.min(
      1.6,
      0.22 * Math.log1p(Math.max(0, Number(item.likes || 0)) * 2
        + Math.max(0, Number(item.reposts || 0)) * 3
        + Math.max(0, Number(item.replies || 0)) * 2),
    );
    return {
      item,
      index,
      score: recency + authorAffinity + topicAffinity + networkAffinity + realEngagement,
      published: Number.isFinite(published) ? published : 0,
    };
  }).sort((a, b) => b.score - a.score || b.published - a.published || a.index - b.index)
    .map(({ item }) => item);
}

/** Explain the strongest observable reasons for a For You placement. */
export function explainSocialFeedItem<T extends SocialFeedRankable>(
  item: T,
  options: SocialFeedRankingOptions = {},
): string[] {
  const authors = new Set((options.followedAuthors || []).map(normalize));
  const topics = new Set((options.followedTopics || []).map((topic) => normalize(topic.replace(/^#/, ""))));
  const reasons: string[] = [];
  if (item.authorKey && authors.has(normalize(item.authorKey))) {
    reasons.push("You follow this creator.");
  }
  const matchedTopics = Array.from(new Set((item.labels || [])
    .filter((label) => topics.has(normalize(label.replace(/^#/, ""))))
    .map((label) => label.replace(/^#/, ""))));
  if (matchedTopics.length) {
    reasons.push("Matches topics you follow: " + matchedTopics.slice(0, 3).map((topic) => "#" + topic).join(", ") + ".");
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
  if (engagement > 0) reasons.push("Real likes, reposts and replies contributed modestly to relevance.");
  if (!reasons.length) reasons.push("A recent public post from the wider community.");
  return reasons;
}
