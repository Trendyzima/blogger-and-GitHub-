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
  media: Array<"media" | "video" | "image" | "audio" | "document" | "link">;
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
  hasAudio?: boolean;
  hasDocument?: boolean;
  hasLink?: boolean;
};
const day = (value: string, end = false): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(value + (end ? "T23:59:59.999Z" : "T00:00:00.000Z"));
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10) !== value) return null;
  return parsed;
};
const cleanHandle = (value: string) => value.trim().replace(/^@+/, "").normalize("NFKC").toLocaleLowerCase();
const cleanTag = (value: string) => value.trim().replace(/^#+/, "").normalize("NFKC").toLocaleLowerCase();
const plainText = (value: string) => String(value || "")
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;|&#160;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/&lt;/gi, "<")
  .replace(/&gt;/gi, ">")
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .normalize("NFKC")
  .toLocaleLowerCase();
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
        if (!value || value.length > 64) result.invalid.push(token); else result.topics.push(cleanTag(value));
      } else if (operator === "since" || operator === "until") {
        const parsed = day(value, operator === "until");
        if (parsed === null) result.invalid.push(token); else if (operator === "since") result.since = parsed; else result.until = parsed;
      } else if (operator === "has") {
        const media = value.toLocaleLowerCase();
        if (!["media", "video", "image", "audio", "document", "link"].includes(media)) result.invalid.push(token);
        else if (!result.media.includes(media as "media" | "video" | "image" | "audio" | "document" | "link")) result.media.push(media as "media" | "video" | "image" | "audio" | "document" | "link");
      } else if (operator === "source") {
        const source = value.toLocaleLowerCase();
        if (source !== "blogger" && source !== "federation") result.invalid.push(token);
        else if (!result.sources.includes(source)) result.sources.push(source);
      } else result.terms.push(token);
    } else if (token.startsWith("#")) {
      const tag = token.match(/^#([\p{L}\p{N}_]{2,64})/u);
      if (tag) result.hashtags.push(cleanTag(tag[1]));
      else result.terms.push(token);
    } else result.terms.push(token);
  }
  if (result.since !== null && result.until !== null && result.since > result.until) result.invalid.push("since: must not be after until:");
  return result;
}
export function matchesAdvancedSearch(query: AdvancedSearchQuery, record: AdvancedSearchRecord): boolean {
  if (query.invalid.length) return false;
  const text = plainText(record.text);
  const author = cleanHandle(String(record.author || ""));
  const mentions = (record.mentions || []).map(cleanHandle);
  const tags = (record.tags || []).map(cleanTag);
  const published = Date.parse(record.published || "");
  if (query.terms.some(term => !text.includes(plainText(term)))) return false;
  if (query.authors.some(value => author !== value && !author.startsWith(value + "@"))) return false;
  if (query.recipients.some(value => !mentions.includes(value) && !mentions.some(mention => mention.split("@")[0] === value))) return false;
  if (query.hashtags.some(value => !tags.includes(value))) return false;
  if (query.topics.some(value => !tags.includes(value) && !text.includes(value))) return false;
  if (query.sources.length && (!record.source || !query.sources.includes(record.source.toLocaleLowerCase() as AdvancedSearchSource))) return false;
  if ((query.since !== null || query.until !== null) && !Number.isFinite(published)) return false;
  if (query.since !== null && published < query.since) return false;
  if (query.until !== null && published > query.until) return false;
  const hasMedia = record.hasMedia ?? Boolean(record.hasImage || record.hasVideo);
  if (query.media.includes("media") && !hasMedia) return false;
  if (query.media.includes("video") && !record.hasVideo) return false;
  if (query.media.includes("image") && !record.hasImage) return false;
  if (query.media.includes("audio") && !record.hasAudio) return false;
  if (query.media.includes("document") && !record.hasDocument) return false;
  const hasLink = record.hasLink ?? /https?:\/\/|<a\b[^>]*\bhref\s*=\s*["']https?:\/\//i.test(String(record.text || ""));
  if (query.media.includes("link") && !hasLink) return false;
  return true;
}
