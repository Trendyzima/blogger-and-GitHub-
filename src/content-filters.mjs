export const MUTE_CONTEXTS = [
  { id: "home", label: "Home and Following" },
  { id: "public", label: "Explore and public timelines" },
  { id: "search", label: "Search results" },
  { id: "notifications", label: "Notifications" },
  { id: "threads", label: "Threads and replies" },
  { id: "profiles", label: "Profile timelines" },
  { id: "media", label: "Video and media" },
  { id: "conversations", label: "Direct conversations" },
];

export const DEFAULT_MUTE_CONTEXTS = MUTE_CONTEXTS.map(context => context.id);

function parseContexts(value) {
  let raw = value;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { raw = null; }
  }
  if (!Array.isArray(raw)) return [...DEFAULT_MUTE_CONTEXTS];
  const allowed = new Set(DEFAULT_MUTE_CONTEXTS);
  const contexts = Array.from(new Set(raw.filter(item => typeof item === "string" && allowed.has(item))));
  return contexts.length ? contexts : [...DEFAULT_MUTE_CONTEXTS];
}

export function normalizeKeywordMuteRule(value) {
  const keyword = String(value?.keyword || "").normalize("NFKC").trim().toLocaleLowerCase();
  const expiresAt = value?.expiresAt ?? value?.expires_at ?? null;
  return {
    keyword,
    contexts: parseContexts(value?.contexts ?? value?.contexts_json),
    wholeWord: Boolean(value?.wholeWord ?? value?.whole_word),
    expiresAt: typeof expiresAt === "string" && expiresAt ? expiresAt : null,
    ...(typeof (value?.createdAt ?? value?.created_at) === "string" ? { createdAt: value.createdAt ?? value.created_at } : {}),
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isKeywordMuted(text, rules, context, now = Date.now()) {
  if (!text || !rules.length) return false;
  const normalizedText = text.normalize("NFKC").toLocaleLowerCase();
  return rules.some(rule => {
    if (!rule.keyword || !rule.contexts.includes(context)) return false;
    if (rule.expiresAt) {
      const expiry = Date.parse(rule.expiresAt);
      if (!Number.isFinite(expiry) || expiry <= now) return false;
    }
    const keyword = rule.keyword.normalize("NFKC").toLocaleLowerCase();
    if (!rule.wholeWord) return normalizedText.includes(keyword);
    const pattern = new RegExp("(^|[^\\p{L}\\p{N}_])" + escapeRegExp(keyword) + "(?=$|[^\\p{L}\\p{N}_])", "u");
    return pattern.test(normalizedText);
  });
}

export function mutedTermsForContext(rules, context, now = Date.now()) {
  return rules.filter(rule => rule.contexts.includes(context) && (!rule.expiresAt || Date.parse(rule.expiresAt) > now)).map(rule => rule.keyword);
}
