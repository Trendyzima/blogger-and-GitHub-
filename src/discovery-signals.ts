export type DiscoveryPost = {
  title: string;
  labels: string[];
  published?: string;
  personalized?: boolean;
  source?: "blogger" | "federation";
};

export type RankedTag = { tag: string; count: number; score: number };
export type RankedTopic = {
  term: string;
  count: number;
  score: number;
  rising: boolean;
  phrase: boolean;
};
export type RankedPlace = {
  place: string;
  region: string;
  count: number;
  score: number;
  rising: boolean;
};

const STOP_WORDS = new Set(
  [
    // English
    "about after again all also any are around as at back be because been before being between both but by can could did do does down each few for from further get got had has have he her here him his how i if in into is it its just less many may me might more most much must my no nor not of off on once one only or other our out over own same she should since so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who why will with within without would you your",
    // Swahili
    "ama au baada bado basi bila chini hivyo huyo hiyo hizo ile ila katika karibu kabisa kama kiasi kila kwanza kuhusu kwa lakini licha mpaka maana mambo mimi mwenyewe mno moja mtu watu na ni ndio naye naye pia sana sasa sisi sehemu sababu yake yao yeye ya za zaidi zake zetu",
    // Common French and Spanish function words
    "avec dans des elle elles est et eux il ils la le les leur lui mais nous par pas pour que qui sa se ses son sur tu un une vous y el ella ellos ellas los las del al como con desde donde esto esta estas este estos fue ha hasta hay la las lo los mas más mi mis no nos o para pero por porque que se sin sobre su sus también te tiene todo tu tus una uno unos unas ya",
  ].join(" ").split(/\s+/),
);

const PLACES: Array<{ place: string; region: string; aliases: string[] }> = [
  { place: "Nairobi", region: "Kenya", aliases: ["nairobi"] },
  { place: "Mombasa", region: "Kenya", aliases: ["mombasa"] },
  { place: "Kisumu", region: "Kenya", aliases: ["kisumu"] },
  { place: "Nakuru", region: "Kenya", aliases: ["nakuru"] },
  { place: "Eldoret", region: "Kenya", aliases: ["eldoret"] },
  { place: "Thika", region: "Kenya", aliases: ["thika"] },
  { place: "Kiambu", region: "Kenya", aliases: ["kiambu"] },
  { place: "Machakos", region: "Kenya", aliases: ["machakos"] },
  { place: "Nyeri", region: "Kenya", aliases: ["nyeri"] },
  { place: "Meru", region: "Kenya", aliases: ["meru"] },
  { place: "Kakamega", region: "Kenya", aliases: ["kakamega"] },
  { place: "Garissa", region: "Kenya", aliases: ["garissa"] },
  { place: "Malindi", region: "Kenya", aliases: ["malindi"] },
  { place: "Naivasha", region: "Kenya", aliases: ["naivasha"] },
  { place: "Kenya", region: "East Africa", aliases: ["kenya"] },
  { place: "Kampala", region: "Uganda", aliases: ["kampala"] },
  { place: "Uganda", region: "East Africa", aliases: ["uganda"] },
  { place: "Dar es Salaam", region: "Tanzania", aliases: ["dar es salaam"] },
  { place: "Arusha", region: "Tanzania", aliases: ["arusha"] },
  { place: "Dodoma", region: "Tanzania", aliases: ["dodoma"] },
  { place: "Tanzania", region: "East Africa", aliases: ["tanzania"] },
  { place: "Kigali", region: "Rwanda", aliases: ["kigali"] },
  { place: "Rwanda", region: "East Africa", aliases: ["rwanda"] },
  { place: "Addis Ababa", region: "Ethiopia", aliases: ["addis ababa"] },
  { place: "Ethiopia", region: "East Africa", aliases: ["ethiopia"] },
  { place: "Juba", region: "South Sudan", aliases: ["juba"] },
  { place: "Mogadishu", region: "Somalia", aliases: ["mogadishu"] },
];

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function ageInDays(published: string | undefined, now: number): number {
  if (!published) return 30;
  const timestamp = Date.parse(published);
  if (!Number.isFinite(timestamp)) return 30;
  return Math.max(0, (now - timestamp) / 86_400_000);
}

function risingSignal(recent: number, previous: number): boolean {
  return recent >= 2 && recent / 3 > Math.max(previous / 11, 0.1) * 1.25;
}

function hasPhrase(haystack: string, phrase: string): boolean {
  return (" " + haystack + " ").includes(" " + normalize(phrase) + " ");
}

/**
 * Analyze only public title/label data from posts already loaded by Testagram.
 * This module makes no network calls and never reads member profile or GPS data.
 */
export function rankDiscoverySignals(
  posts: DiscoveryPost[],
  now = Date.now(),
): { tags: RankedTag[]; topics: RankedTopic[]; places: RankedPlace[] } {
  const tags = new Map<string, RankedTag>();
  const topics = new Map<string, {
    term: string; count: number; recent: number; previous: number; older: number; score: number; phrase: boolean;
  }>();
  const places = new Map<string, {
    place: string; region: string; count: number; recent: number; previous: number; older: number; score: number;
  }>();

  for (const post of posts) {
    const age = ageInDays(post.published, now);
    const recencyWeight = Math.exp(-age / 10) * (post.personalized ? 1.15 : 1);
    const title = normalize(post.title || "");
    const normalizedLabels = (post.labels || []).map((label) => normalize(String(label).replace(/^#/, "")));
    const sourceText = [title, ...normalizedLabels].filter(Boolean).join(" ");

    const seenLabels = new Set<string>();
    for (const rawLabel of post.labels || []) {
      const display = String(rawLabel).replace(/^#/, "").trim();
      const key = normalize(display);
      if (!key || seenLabels.has(key)) continue;
      seenLabels.add(key);
      const current = tags.get(key) || { tag: display, count: 0, score: 0 };
      current.count += 1;
      current.score += recencyWeight;
      tags.set(key, current);
    }

    const words = title.split(" ").filter(Boolean);
    const usefulWords = words.map((word) => STOP_WORDS.has(word) || /^\d+$/.test(word) ? "" : word);
    const terms = new Map<string, boolean>();
    for (const word of usefulWords) if (word.length >= 3) terms.set(word, false);
    for (let index = 0; index < usefulWords.length - 1; index += 1) {
      const first = usefulWords[index];
      const second = usefulWords[index + 1];
      if (first && second && first.length >= 3 && second.length >= 3) {
        terms.set(first + " " + second, true);
      }
    }

    for (const [term, phrase] of terms) {
      const current = topics.get(term) || {
        term, count: 0, recent: 0, previous: 0, older: 0, score: 0, phrase,
      };
      current.count += 1;
      if (age <= 3) { current.recent += 1; current.score += 2 * (post.personalized ? 1.15 : 1); }
      else if (age <= 14) { current.previous += 1; current.score += 0.35 * (post.personalized ? 1.15 : 1); }
      else if (age <= 30) { current.older += 1; current.score += 0.05 * (post.personalized ? 1.15 : 1); }
      topics.set(term, current);
    }

    const matchedPlaces = new Set<string>();
    for (const entry of PLACES) {
      if (!entry.aliases.some((alias) => hasPhrase(sourceText, alias))) continue;
      const key = normalize(entry.place);
      if (matchedPlaces.has(key)) continue;
      matchedPlaces.add(key);
      const current = places.get(key) || {
        place: entry.place, region: entry.region, count: 0, recent: 0, previous: 0, older: 0, score: 0,
      };
      current.count += 1;
      if (age <= 3) { current.recent += 1; current.score += 2 * (post.personalized ? 1.15 : 1); }
      else if (age <= 14) { current.previous += 1; current.score += 0.35 * (post.personalized ? 1.15 : 1); }
      else if (age <= 30) { current.older += 1; current.score += 0.05 * (post.personalized ? 1.15 : 1); }
      places.set(key, current);
    }
  }

  const rankedTags = Array.from(tags.values())
    .sort((a, b) => b.score - a.score || b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 12);

  const rankedTopics = Array.from(topics.values())
    .map((item) => ({
      term: item.term,
      count: item.count,
      score: item.score,
      rising: risingSignal(item.recent, item.previous),
      phrase: item.phrase,
    }))
    .sort((a, b) =>
      Number(b.rising) - Number(a.rising) ||
      Number(b.phrase) - Number(a.phrase) ||
      b.score - a.score || b.count - a.count || a.term.localeCompare(b.term),
    )
    .slice(0, 12);

  const rankedPlaces = Array.from(places.values())
    .map((item) => ({
      place: item.place,
      region: item.region,
      count: item.count,
      score: item.score,
      rising: risingSignal(item.recent, item.previous),
    }))
    .sort((a, b) =>
      Number(b.rising) - Number(a.rising) ||
      b.score - a.score || b.count - a.count || a.place.localeCompare(b.place),
    )
    .slice(0, 8);

  return { tags: rankedTags, topics: rankedTopics, places: rankedPlaces };
}

/** Recommend tags from the already-loaded public feed, excluding tags already selected. */
export function suggestComposerHashtags(
  posts: DiscoveryPost[],
  selected: string[],
  limit = 8,
): RankedTag[] {
  const existing = new Set(
    selected.map((tag) => tag.replace(/^#/, "").trim().toLocaleLowerCase()).filter(Boolean),
  );
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.min(20, Math.floor(limit))) : 8;
  return rankDiscoverySignals(posts).tags
    .filter((item) => !existing.has(item.tag.toLocaleLowerCase()))
    .slice(0, safeLimit);
}
