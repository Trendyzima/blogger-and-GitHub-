export type BloggerPostInput = {
  blogId: string;
  title: string;
  content: string;
  labels: string[];
  draft: boolean;
  quoteOf?: string;
  quoteOfTitle?: string;
  quoteOfAuthor?: string;
  sourceMediaAssetId?: string;
};

function isBloggerNativeVideoEmbedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase() === "www.blogger.com" &&
      url.pathname === "/video.g" && !url.username && !url.password && !url.port &&
      (url.searchParams.get("token") || "").length >= 8;
  } catch { return false; }
}

function isSafeYouTubeEmbedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.toLowerCase() === "www.youtube-nocookie.com" &&
      /^\/embed\/[A-Za-z0-9_-]{11}$/.test(url.pathname) && !url.username && !url.password &&
      !url.port && !url.hash && Array.from(url.searchParams.keys()).every(key => ["start", "end", "rel", "modestbranding"].includes(key));
  } catch { return false; }
}

const ALLOWED_TAGS = new Set([
  "p", "br", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li",
  "blockquote", "h2", "h3", "a", "img", "video", "track", "iframe"
]);
const ALLOWED_ATTRIBUTES = new Set([
  "href", "src", "alt", "title", "controls", "playsinline", "target", "rel", "allow", "allowfullscreen",
  "kind", "srclang", "label", "default"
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

export type BloggerMediaReference = { url: string; mediaType: "image" | "video"; nativeEmbed: boolean };

export function extractBloggerMediaReferences(content: string): BloggerMediaReference[] {
  const references: BloggerMediaReference[] = [];
  const seen = new Set<string>();
  const tags = /<(img|video|iframe)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(content))) {
    const tag = match[1].toLowerCase();
    const source = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[2]);
    const rawUrl = (source?.[1] ?? source?.[2] ?? source?.[3] ?? "").replace(/&amp;/gi, "&");
    if (!rawUrl) continue;
    let url: string;
    try { url = new URL(rawUrl).href; } catch { continue; }
    // YouTube embeds are provider-owned references, not Blogger media-library assets.
    if (tag === "iframe" && isSafeYouTubeEmbedUrl(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    references.push({ url, mediaType: tag === "img" ? "image" : "video", nativeEmbed: tag === "iframe" });
  }
  return references;
}

export function extractYouTubeVideoIds(content: string): string[] {
  const ids = new Set<string>();
  const tags = /<iframe\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(content))) {
    const source = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1]);
    const raw = (source?.[1] ?? source?.[2] ?? source?.[3] ?? "").replace(/&amp;/gi, "&");
    if (!raw) continue;
    try {
      const url = new URL(raw);
      if (!isSafeYouTubeEmbedUrl(url.href)) continue;
      ids.add(url.pathname.slice("/embed/".length));
    } catch {}
  }
  return Array.from(ids);
}

function isCaptionLanguageTag(value: string): boolean {
  try { return Intl.getCanonicalLocales(value).length === 1; }
  catch { return false; }
}

function isSafeWebVttUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      url.href.length <= 2048 && url.pathname.toLowerCase().endsWith(".vtt");
  } catch { return false; }
}

function safePostMarkup(content: string): boolean {
  if (/<!--|<!doctype|<\?|<\s*(?:script|style|object|embed|svg|math|form|input|button|meta|link|base)\b/i.test(content)) return false;
  const tags = /<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  let videoDepth = 0;
  let defaultCaptionCount = 0;
  let videoCaptionCount = 0;
  let captionLanguages = new Set<string>();
  while ((match = tags.exec(content))) {
    const tag = match[1].toLowerCase();
    const closing = match[0].startsWith("</");
    if (!ALLOWED_TAGS.has(tag)) return false;
    if (tag === "track" && (closing || videoDepth < 1)) return false;
    if (tag === "video" && closing && videoDepth < 1) return false;
    if (tag === "video" && !closing && videoDepth > 0) return false;
    const attributes = match[2].replace(/\/\s*$/, "");
    if (tag === "video" && !closing && !/\bsrc\s*=/i.test(attributes)) return false;
    if (tag === "track" && ++videoCaptionCount > 8) return false;
    if (tag === "iframe" && !match[0].startsWith("</") && !/\bsrc\s*=/i.test(attributes)) return false;
    const attrPattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    const seenAttributes = new Set<string>();
    let attr: RegExpExecArray | null;
    while ((attr = attrPattern.exec(attributes))) {
      const name = attr[1].toLowerCase();
      if (seenAttributes.has(name)) return false;
      seenAttributes.add(name);
      const value = attr[2] ?? attr[3] ?? attr[4] ?? "";
      if (!ALLOWED_ATTRIBUTES.has(name)) return false;
      if ((name === "controls" || name === "playsinline") && value !== "") return false;
      if (name === "src") {
        if (tag === "iframe") { if (!isBloggerNativeVideoEmbedUrl(value) && !isSafeYouTubeEmbedUrl(value)) return false; }
        else if (tag === "track") { if (!isSafeWebVttUrl(value)) return false; }
        else if ((tag !== "img" && tag !== "video") || !isBloggerMediaUrl(value)) return false;
      }
      if (name === "kind" && (tag !== "track" || !["captions", "subtitles"].includes(value))) return false;
      if (name === "srclang") {
        let language = "";
        try { language = Intl.getCanonicalLocales(value)[0]?.toLowerCase() || ""; } catch { return false; }
        if (tag !== "track" || !language || captionLanguages.has(language)) return false;
        captionLanguages.add(language);
      }
      if (name === "label" && (tag !== "track" || !value.trim() || value.length > 48)) return false;
      if (name === "default") {
        if (tag !== "track" || value !== "" || ++defaultCaptionCount > 1) return false;
      }
      if (["kind", "srclang", "label"].includes(name) && tag !== "track") return false;
      if (name === "allow" && (tag !== "iframe" || value !== "autoplay; encrypted-media; picture-in-picture")) return false;
      if (name === "allowfullscreen" && (tag !== "iframe" || value !== "")) return false;
      if (name === "href") {
        try {
          const url = new URL(value);
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return false;
        } catch { return false; }
      }
      if (name === "target" && value !== "_blank") return false;
      if (name === "rel" && !/^(noopener noreferrer|noreferrer noopener)$/i.test(value)) return false;
    }
    if (tag === "track" && (!seenAttributes.has("src") || !seenAttributes.has("srclang"))) return false;
    if (tag === "video") {
      if (closing) videoDepth = Math.max(0, videoDepth - 1);
      else { videoDepth++; defaultCaptionCount = 0; videoCaptionCount = 0; captionLanguages = new Set<string>(); }
    }
  }
  if (videoDepth !== 0) return false;
  // Reject stray or malformed angle brackets that were not part of a recognized tag.
  const withoutTags = content.replace(tags, "");
  return !/[<>]/.test(withoutTags);
}

export type NativePostInput = { title:string; content:string; labels:string[] };

export function validateNativePostInput(value: unknown): { ok:true; value:NativePostInput } | { ok:false; error:string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok:false, error:"Invalid native post payload" };
  const input=value as Record<string,unknown>;
  const title=typeof input.title==="string"?input.title.trim():"";
  const content=typeof input.content==="string"?input.content.trim():"";
  if(!title||title.length>300)return {ok:false,error:"Post title must contain 1–300 characters"};
  if(!content||content.length>100_000)return {ok:false,error:"Post content must contain 1–100,000 characters"};
  if(!safePostMarkup(content))return {ok:false,error:"Post content contains unsupported HTML or an unsafe link"};
  if(extractBloggerMediaReferences(content).length)return {ok:false,error:"Native publishing currently accepts text and links only; use the verified media provider for attachments"};
  const rawLabels=input.labels===undefined?[]:input.labels;
  if(!Array.isArray(rawLabels)||rawLabels.length>20||rawLabels.some(label=>typeof label!=="string"||!label.trim()||label.trim().length>100))return {ok:false,error:"A post can have up to 20 labels, each 1–100 characters"};
  const labels=Array.from(new Set(rawLabels.map(label=>(label as string).trim().replace(/^#/,""))));
  if(labels.some(label=>!label))return {ok:false,error:"Post labels cannot be empty"};
  return {ok:true,value:{title,content,labels}};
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
  let sourceMediaAssetId: string | undefined;
  if (input.sourceMediaAssetId !== undefined) {
    if (typeof input.sourceMediaAssetId !== "string" || !/^med_[A-Za-z0-9_-]{12,80}$/.test(input.sourceMediaAssetId)) return { ok: false, error: "A verified Blogger media asset is required to finalize its existing Blogger draft" };
    sourceMediaAssetId = input.sourceMediaAssetId;
  }
  return { ok: true, value: { blogId, title, content, labels, draft: input.draft === true, quoteOf, quoteOfTitle, quoteOfAuthor, sourceMediaAssetId } };
}
