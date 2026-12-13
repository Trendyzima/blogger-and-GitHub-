export type AdvancedSearchSource = "blogger" | "federation";
export type AdvancedSearchQuery = {
  terms: string[];
  authors: string[];
  recipients: string[];
  hashtags: string[];
  topics: string[];
  sources: AdvancedSearchSource[];
  since: number | null;
  until: number | null;
  media: Array<"media" | "video" | "image" | "link">;
  invalid: string[];
};
export type AdvancedSearchRecord = {
  text: string;
  author?: string | null;
  mentions?: string[];
  tags?: string[];
  published?: string | null;
  source?: AdvancedSearchSource;
  hasMedia?: boolean;
  hasVideo?: boolean;
  hasImage?: boolean;
};
const day = (value: string, end = false): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(value + (end ? "T23:59:59.999Z" : "T00:00:00.000Z"));
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10) !== value) return null;
  return parsed;
};
const cleanHandle = (value: string) => value.trim().replace(/^@+/, "").normalize("NFKC").toLocaleLowerCase();
const words = (value: string) => Array.from(value.matchAll(/"([^"]+)"|'([^']+)'|(\S+)/g), match => match[1] ?? match[2] ?? match[3]);
export function parseAdvancedSearchQuery(input: string): AdvancedSearchQuery {
  const result: AdvancedSearchQuery = { terms: [], authors: [], recipients: [], hashtags: [], topics: [], sources: [], since: null, until: null, media: [], invalid: [] };
  for (const token of words(input.trim())) {
    const colon = token.indexOf(":");
    if (colon > 0) {
      const operator = token.slice(0, colon).toLocaleLowerCase();
      const value = token.slice(colon + 1).trim();
      if (operator === "from" || operator === "to") {
        if (!/^[a-zA-Z0-9_.@-]{2,80}$/.test(value)) { result.invalid.push(token); continue; }
        (operator === "from" ? result.authors : result.recipients).push(cleanHandle(value));
      } else if (operator === "topic") {
        if (!value || value.length > 64) result.invalid.push(token); else result.topics.push(value.replace(/^#/, "").toLocaleLowerCase());
      } else if (operator === "since" || operator === "until") {
        const parsed = day(value, operator === "until");
        if (parsed === null) result.invalid.push(token); else if (operator === "since") result.since = parsed; else result.until = parsed;
      } else if (operator === "has") {
        const media = value.toLocaleLowerCase();
        if (!["media", "video", "image", "link"].includes(media)) result.invalid.push(token);
        else if (!result.media.includes(media as "media" | "video" | "image" | "link")) result.media.push(media as "media" | "video" | "image" | "link");
      } else if (operator === "source") {
        const source = value.toLocaleLowerCase();
        if (source !== "blogger" && source !== "federation") result.invalid.push(token);
        else if (!result.sources.includes(source)) result.sources.push(source);
      } else result.terms.push(token);
    } else if (token.startsWith("#") && token.length > 1) result.hashtags.push(token.slice(1).toLocaleLowerCase());
    else result.terms.push(token);
  }
  if (result.since !== null && result.until !== null && result.since > result.until) result.invalid.push("since: must not be after until:");
  return result;
}
export function matchesAdvancedSearch(query: AdvancedSearchQuery, record: AdvancedSearchRecord): boolean {
  if (query.invalid.length) return false;
  const text = String(record.text || "").normalize("NFKC").toLocaleLowerCase();
  const author = cleanHandle(String(record.author || ""));
  
  const mentions = (record.mentions || []).map(cleanHandle);
  const tags = (record.tags || []).map(tag => tag.replace(/^#/, "").toLocaleLowerCase());
  const published = Date.parse(record.published || "");
  if (query.terms.some(term => !text.includes(term.normalize("NFKC").toLocaleLowerCase()))) return false;
  if (query.authors.some(value => author !== value && !author.startsWith(value + "@"))) return false;
  if (query.recipients.some(value => !mentions.includes(value) && !text.includes("@" + value))) return false;
  if (query.hashtags.some(value => !tags.includes(value) && !text.includes("#" + value))) return false;
  if (query.topics.some(value => !tags.includes(value) && !text.includes(value))) return false;
  if (query.sources.length && (!record.source || !query.sources.includes(record.source))) return false;
  if ((query.since !== null || query.until !== null) && !Number.isFinite(published)) return false;
  if (query.since !== null && published < query.since) return false;
  if (query.until !== null && published > query.until) return false;
  if (query.media.includes("media") && !record.hasMedia) return false;
  if (query.media.includes("video") && !record.hasVideo) return false;
  if (query.media.includes("image") && !record.hasImage) return false;
  if (query.media.includes("link") && !/https?:\/\//i.test(text)) return false;
  return true;
}
