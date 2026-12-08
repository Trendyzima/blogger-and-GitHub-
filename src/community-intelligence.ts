export type CommunityPulseCandidate = {
  id: string;
  title: string;
  published?: string;
  recentReplies?: number;
  uniqueParticipants?: number;
  source?: "blogger" | "federation";
};

export type CommunityPulseItem = CommunityPulseCandidate & {
  score: number;
  ageHours: number;
};

/**
 * Select conversations gaining real replies from multiple voices.
 * Freshness and breadth matter; raw likes/reposts are intentionally excluded.
 */
export function rankCommunityPulse<T extends CommunityPulseCandidate>(
  items: T[],
  now = Date.now(),
  limit = 4,
): Array<T & { score: number; ageHours: number }> {
  const boundedLimit = Math.max(0, Math.min(8, Math.floor(limit)));
  return items.map((item, index) => {
    const published = Date.parse(item.published || "");
    const ageHours = Number.isFinite(published) ? Math.max(0, (now - published) / 3_600_000) : 1e6;
    const recentReplies = Math.max(0, Number(item.recentReplies || 0));
    const participants = Math.max(0, Number(item.uniqueParticipants || 0));
    const freshness = Math.exp(-ageHours / 36);
    const conversation = Math.min(1.2, 0.42 * Math.log1p(recentReplies));
    const breadth = Math.min(0.8, 0.32 * Math.log1p(participants));
    return { ...item, ageHours, score: freshness * (conversation + breadth), index };
  }).filter(item =>
    item.ageHours <= 72 &&
    (Number(item.recentReplies || 0) >= 1 || Number(item.uniqueParticipants || 0) >= 2) &&
    item.score > 0
  ).sort((a, b) => b.score - a.score || b.ageHours - a.ageHours || a.index - b.index)
    .slice(0, boundedLimit)
    .map(({ index: _index, ...item }) => item as T & { score: number; ageHours: number });
}
