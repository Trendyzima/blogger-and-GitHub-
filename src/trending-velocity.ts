export type TrendingSignalPost = {
  id?: string;
  url?: string;
  title: string;
  labels?: string[];
  published?: string;
  authorKey?: string;
  source?: string;
};

export type TrendingVelocityOptions = {
  now?: number;
  windowHours?: number;
  baselineDays?: number;
  minimumPosts?: number;
  minimumAuthors?: number;
  limit?: number;
};

export type TrendingTopic = {
  topic: string;
  display: string;
  currentPosts: number;
  previousPosts: number;
  priorDailyAverage: number;
  uniqueAuthors: number;
  velocityPerHour: number;
  growthRatio: number;
  acceleration: number;
  score: number;
  rising: boolean;
  emerging: boolean;
};

const STOP_WORDS = new Set(
  "about after again also and are because been before being between both but can could did does each from have here how into its just more most not only other our out over same should some than that the their them then there these they this those through too very was were what when where which while who will with you your".split(" "),
);

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "")
    .toLocaleLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim().replace(/\\s+/g, " ");
}

function postIdentity(post: TrendingSignalPost, timestamp: number): string {
  if (post.url) {
    try {
      const url = new URL(post.url);
      url.hash = "";
      if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\\/+$/, "");
      return "url:" + url.toString();
    } catch {
      return "url:" + post.url.trim();
    }
  }
  if (post.id) return (post.source || "local") + ":id:" + post.id;
  return [
    post.source || "local",
    normalize(post.authorKey || ""),
    timestamp,
    normalize(post.title || ""),
  ].join(":");
}

function extractTopics(post: TrendingSignalPost): Map<string, string> {
  const topics = new Map<string, string>();
  for (const label of post.labels || []) {
    const display = String(label).replace(/^#/, "").trim();
    const key = normalize(display);
    if (key.length >= 2) topics.set(key, display);
  }
  const words = normalize(post.title || "").split(" ");
  const validWord = (word: string) =>
    word.length >= 3 && !STOP_WORDS.has(word) && !/^\\d+$/.test(word);
  for (const word of words) {
    if (validWord(word) && !topics.has(word)) topics.set(word, word);
  }
  // Only form phrases from adjacent original tokens; never bridge stop words.
  for (let i = 0; i < words.length - 1; i += 1) {
    if (!validWord(words[i]) || !validWord(words[i + 1])) continue;
    const phrase = words[i] + " " + words[i + 1];
    if (!topics.has(phrase)) topics.set(phrase, phrase);
  }
  return topics;
}

/**
 * Detect momentum from distinct posts in adjacent time windows.
 * Uses only public metadata supplied by the caller; no synthetic engagement,
 * member profiling, network requests, or location signals are introduced.
 */
export function rankTrendingVelocity(
  posts: TrendingSignalPost[],
  options: TrendingVelocityOptions = {},
): TrendingTopic[] {
  const now = options.now ?? Date.now();
  const windowHours = Math.max(1, Math.min(168, options.windowHours ?? 24));
  const windowMs = windowHours * 3_600_000;
  const baselineDays = Math.max(1, Math.min(30, options.baselineDays ?? 7));
  const minimumPosts = Math.max(2, options.minimumPosts ?? 3);
  const minimumAuthors = Math.max(1, options.minimumAuthors ?? 2);
  const limit = Math.max(1, Math.min(50, options.limit ?? 12));
  const buckets = new Map<string, {
    display: string; current: Set<string>; previous: Set<string>;
    baseline: Set<string>; authors: Set<string>;
  }>();
  const seenPosts = new Set<string>();

  for (const post of posts) {
    const timestamp = Date.parse(post.published || "");
    if (!Number.isFinite(timestamp) || timestamp > now || timestamp < now - (baselineDays * 86_400_000 + windowMs * 2)) continue;
    const postKey = postIdentity(post, timestamp);
    if (seenPosts.has(postKey)) continue;
    seenPosts.add(postKey);
    const age = now - timestamp;
    const window = age <= windowMs ? "current" : age <= windowMs * 2 ? "previous" : "baseline";
    const author = normalize(post.authorKey || "");
    for (const [key, display] of extractTopics(post)) {
      const bucket = buckets.get(key) || {
        display, current: new Set<string>(), previous: new Set<string>(),
        baseline: new Set<string>(), authors: new Set<string>(),
      };
      bucket[window].add(postKey);
      if (window === "current" && author) bucket.authors.add(author);
      buckets.set(key, bucket);
    }
  }

  return Array.from(buckets.entries()).map(([topic, bucket]) => {
    const currentPosts = bucket.current.size;
    const previousPosts = bucket.previous.size;
    const priorDailyAverage = bucket.baseline.size / baselineDays;
    const velocityPerHour = currentPosts / windowHours;
    const priorWindowRate = previousPosts / windowHours;
    const smoothedGrowth = (currentPosts + 0.5) / (previousPosts + 0.5);
    const baselineRate = priorDailyAverage / 24;
    const acceleration = velocityPerHour - priorWindowRate;
    const growthRatio = Math.min(100, smoothedGrowth);
    const uniqueAuthors = bucket.authors.size;
    const rising = currentPosts >= minimumPosts &&
      (currentPosts >= previousPosts * 1.5 || acceleration >= 0.04);
    const emerging = rising && uniqueAuthors >= minimumAuthors &&
      currentPosts >= Math.max(minimumPosts, Math.ceil(priorDailyAverage * 1.5)) &&
      velocityPerHour > baselineRate;
    const score = (Math.log1p(currentPosts) * 2) +
      (Math.log1p(growthRatio) * 1.5) +
      (Math.max(0, acceleration) * 12) +
      (Math.log1p(uniqueAuthors) * 0.8);
    return {
      topic, display: bucket.display, currentPosts, previousPosts,
      priorDailyAverage: Number(priorDailyAverage.toFixed(2)), uniqueAuthors,
      velocityPerHour: Number(velocityPerHour.toFixed(4)),
      growthRatio: Number(growthRatio.toFixed(2)),
      acceleration: Number(acceleration.toFixed(4)),
      score: Number(score.toFixed(4)), rising, emerging,
    };
  }).filter((item) => item.currentPosts >= minimumPosts)
    .sort((a, b) => Number(b.emerging) - Number(a.emerging) ||
      Number(b.rising) - Number(a.rising) || b.score - a.score ||
      b.currentPosts - a.currentPosts || a.topic.localeCompare(b.topic))
    .slice(0, limit);
}
