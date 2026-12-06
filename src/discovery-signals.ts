export type DiscoveryPost = {
  title: string;
  labels: string[];
  published?: string;
};

export type RankedTag = {
  tag: string;
  count: number;
  score: number;
};

export type RankedTopic = {
  term: string;
  count: number;
  score: number;
  rising: boolean;
};

const STOP_WORDS = new Set(
  "about after again all also and any are around as at back be because been before being between both but by can could did do does down each few for from further get got had has have he her here him his how i if in into is it its just less many may me might more most much must my no nor not of off on once one only or other our out over own same she should since so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who why will with within without would you your".split(" "),
);

function ageInDays(published: string | undefined, now: number): number {
  if (!published) return 30;
  const timestamp = Date.parse(published);
  if (!Number.isFinite(timestamp)) return 30;
  return Math.max(0, (now - timestamp) / 86_400_000);
}

/**
 * Rank discovery signals from posts already loaded by the client.
 * No API calls, private member data, engagement counters, or synthetic signals.
 */
export function rankDiscoverySignals(
  posts: DiscoveryPost[],
  now = Date.now(),
): { tags: RankedTag[]; topics: RankedTopic[] } {
  const tags = new Map<string, RankedTag>();
  const topics = new Map<
    string,
    { term: string; count: number; recent: number; previous: number; older: number }
  >();

  for (const post of posts) {
    const age = ageInDays(post.published, now);
    const recencyWeight = Math.exp(-age / 10);
    const seenLabels = new Set<string>();

    for (const rawLabel of post.labels || []) {
      const display = String(rawLabel).replace(/^#/, "").trim();
      const key = display.toLocaleLowerCase();
      if (!key || seenLabels.has(key)) continue;
      seenLabels.add(key);
      const current = tags.get(key) || { tag: display, count: 0, score: 0 };
      current.count += 1;
      current.score += recencyWeight;
      tags.set(key, current);
    }

    const titleTerms = new Set(
      (post.title || "").toLocaleLowerCase().match(/[\p{L}\p{N}-]{3,}/gu) || [],
    );
    for (const term of titleTerms) {
      if (STOP_WORDS.has(term) || /^\d+$/.test(term)) continue;
      const current = topics.get(term) || {
        term,
        count: 0,
        recent: 0,
        previous: 0,
        older: 0,
      };
      current.count += 1;
      if (age <= 3) current.recent += 1;
      else if (age <= 14) current.previous += 1;
      else if (age <= 30) current.older += 1;
      topics.set(term, current);
    }
  }

  const rankedTags = Array.from(tags.values())
    .sort((a, b) => b.score - a.score || b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 12);

  const rankedTopics = Array.from(topics.values())
    .map((item) => {
      const recentRate = item.recent / 3;
      const previousRate = item.previous / 11;
      const rising =
        item.recent >= 2 && recentRate > Math.max(previousRate, 0.1) * 1.25;
      return {
        term: item.term,
        count: item.count,
        score: item.recent * 2 + item.previous * 0.35 + item.older * 0.05,
        rising,
      };
    })
    .sort(
      (a, b) =>
        Number(b.rising) - Number(a.rising) ||
        b.score - a.score ||
        b.count - a.count ||
        a.term.localeCompare(b.term),
    )
    .slice(0, 10);

  return { tags: rankedTags, topics: rankedTopics };
}
