const blockedPublicContent = /\\b(porn(?:ography)?|nsfw|xxx|nudes?|naked|erotic|fetish|hentai|onlyfans|escorts?|prostitut(?:e|ion)|strip(?:per|tease)|explicit sexual content|adult content|sex tape|sex video|sex photos?|horny|blowjobs?|handjobs?|puss(?:y|ies)|dicks?|cocks?|cum(?:shots?)?|orgasm(?:s)?|masturbat(?:e|ion)|sluts?|whores?|ass\\s*ride|hardcore\\s*f[\\W_]*u?c?k)\\b|18\\s*\\+/i;

export function isGeneralAudienceContentAllowed(value: string): boolean {
  return !blockedPublicContent.test(String(value || ""));
}

export function isGeneralAudienceTopicAllowed(value: string): boolean {
  const topic = String(value || "").normalize("NFKC").replace(/^#+/, "").trim();
  return topic.length >= 2 && topic.length <= 48 && isGeneralAudienceContentAllowed(topic);
}
