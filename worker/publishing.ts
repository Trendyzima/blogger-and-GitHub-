export type BloggerPostInput = {
  blogId: string;
  title: string;
  content: string;
  labels: string[];
  draft: boolean;
  quoteOf?: string;
  quoteOfTitle?: string;
  quoteOfAuthor?: string;
};

const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li",
  "blockquote", "h2", "h3", "a", "img", "video", "iframe"
]);
const ALLOWED_ATTRIBUTES = new Set([
  "href", "src", "alt", "title", "controls", "playsinline", "target", "rel", "allowfullscreen"
]);

function isBloggerMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") ||
       host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com"));
  } catch {
    return false;
  }
}

function isBloggerVideoEmbedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase() === "www.blogger.com" &&
      !url.username && !url.password && !url.port && url.pathname === "/video.g" &&
      (url.searchParams.get("token") || "").length >= 8 && !url.hash;
  } catch { return false; }
}

function safePostMarkup(content: string): boolean {
  if (/<!--|<!doctype|<\?|<\s*(?:script|style|object|embed|svg|math|form|input|button|meta|link|base)\b/i.test(content)) return false;
  const tags = /<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(content))) {
    const tag = match[1].toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return false;
    const attributes = match[2].replace(/\/\s*$/, "");
    const requiresIframeSource = tag === "iframe" && !match[0].startsWith("</");
    let hasSafeIframeSource = !requiresIframeSource;
    const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let attr: RegExpExecArray | null;
    while ((attr = attrPattern.exec(attributes))) {
      const name = attr[1].toLowerCase();
      const value = attr[2] ?? attr[3] ?? attr[4] ?? "";
      if (!ALLOWED_ATTRIBUTES.has(name)) return false;
      if ((name === "controls" || name === "playsinline" || name === "allowfullscreen") && value !== "") return false;
      if (name === "src") {
        if (tag === "iframe") { if (!isBloggerVideoEmbedUrl(value)) return false; hasSafeIframeSource = true; }
        else if ((tag !== "img" && tag !== "video") || !isBloggerMediaUrl(value)) return false;
      }
      if (tag === "iframe" && name !== "src" && name !== "allowfullscreen") return false;
      if (name === "href") {
        try {
          const url = new URL(value);
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return false;
        } catch { return false; }
      }
      if (name === "target" && value !== "_blank") return false;
      if (name === "rel" && !/^(noopener noreferrer|noreferrer noopener)$/i.test(value)) return false;
    }
    if (requiresIframeSource && !hasSafeIframeSource) return false;
  }
  // Reject stray or malformed angle brackets that were not part of a recognized tag.
  const withoutTags = content.replace(tags, "");
  return !/[<>]/.test(withoutTags);
}

export function validateBloggerPostInput(value: unknown): { ok: true; value: BloggerPostInput } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Invalid post payload" };
  const input = value as Record<string, unknown>;
  const blogId = typeof input.blogId === "string" ? input.blogId.trim() : "";
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const content = typeof input.content === "string" ? input.content.trim() : "";
  if (!/^\d{5,30}$/.test(blogId)) return { ok: false, error: "Choose a valid connected Blogger blog" };
  if (!title || title.length > 300) return { ok: false, error: "Post title must contain 1–300 characters" };
  if (!content || content.length > 100_000) return { ok: false, error: "Post content must contain 1–100,000 characters" };
  if (!safePostMarkup(content)) return { ok: false, error: "Post content contains unsupported HTML or an unsafe media/link URL" };
  const rawLabels = input.labels === undefined ? [] : input.labels;
  if (!Array.isArray(rawLabels) || rawLabels.length > 20 || rawLabels.some(label => typeof label !== "string" || !label.trim() || label.trim().length > 100)) {
    return { ok: false, error: "A post can have up to 20 labels, each 1–100 characters" };
  }
  const labels = Array.from(new Set(rawLabels.map(label => (label as string).trim().replace(/^#/, ""))));
  if (labels.some(label => !label)) return { ok: false, error: "Post labels cannot be empty" };
  if (input.draft !== undefined && typeof input.draft !== "boolean") return { ok: false, error: "Draft must be true or false" };
  let quoteOf: string | undefined;
  let quoteOfTitle: string | undefined;
  let quoteOfAuthor: string | undefined;
  if (input.quoteOf !== undefined) {
    if (typeof input.quoteOf !== "string" || input.quoteOf.length > 2048) return { ok: false, error: "Quoted post URL is invalid" };
    try { const target = new URL(input.quoteOf); if (!["https:","http:"].includes(target.protocol) || target.username || target.password) throw Error(); quoteOf = target.href; } catch { return { ok: false, error: "Quoted post must have a valid HTTP or HTTPS URL" }; }
    if (typeof input.quoteOfTitle !== "string" || !input.quoteOfTitle.trim() || input.quoteOfTitle.trim().length > 300) return { ok: false, error: "Quoted post title must contain 1–300 characters" };
    quoteOfTitle = input.quoteOfTitle.trim();
    if (typeof input.quoteOfAuthor !== "string" || !input.quoteOfAuthor.trim() || input.quoteOfAuthor.trim().length > 160) return { ok: false, error: "Quoted post author must contain 1–160 characters" };
    quoteOfAuthor = input.quoteOfAuthor.trim();
  } else if (input.quoteOfTitle !== undefined || input.quoteOfAuthor !== undefined) return { ok: false, error: "Quoted post URL is required" };
  return { ok: true, value: { blogId, title, content, labels, draft: input.draft === true, quoteOf, quoteOfTitle, quoteOfAuthor } };
}
