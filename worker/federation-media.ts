export type FederatedMediaAttachment = {
  type: "Image" | "Document";
  mediaType: string;
  url: string;
  name?: string;
};

const BLOGGER_MEDIA_HOST = /^(?:[^.]+\.)*(?:blogger\.googleusercontent\.com|bp\.blogspot\.com)$/i;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/ogg"]);

function attributes(tag: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    values[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? "").replace(/&amp;/g, "&").trim();
  }
  return values;
}

function bloggerUrl(value: string): string {
  try {
    const url = new URL(value);
    const nativeBloggerVideo = url.hostname.toLowerCase() === "www.blogger.com" && url.pathname === "/video.g" && (url.searchParams.get("token") || "").length >= 8;
    if (url.protocol !== "https:" || !(BLOGGER_MEDIA_HOST.test(url.hostname) || nativeBloggerVideo) || url.username || url.password || url.port) return "";
    return url.href;
  } catch { return ""; }
}

export function isBloggerMediaUrl(value: string): boolean {
  return !!bloggerUrl(value);
}

function videoMime(url: string, declared: string, known: Record<string, string>): string {
  const mime = (known[url] || declared || "").split(";", 1)[0].trim().toLowerCase();
  if (VIDEO_TYPES.has(mime)) return mime;
  const path = new URL(url).pathname.toLowerCase();
  if (path.endsWith(".mp4")) return "video/mp4";
  if (path.endsWith(".webm")) return "video/webm";
  if (path.endsWith(".ogv") || path.endsWith(".ogg")) return "video/ogg";
  return "";
}

/** Extract only Blogger-owned media URLs for outbound ActivityPub attachments. */
export function extractBloggerMediaAttachments(html: string, knownMimeByUrl: Record<string, string> = {}): FederatedMediaAttachment[] {
  const result: FederatedMediaAttachment[] = [];
  const seen = new Set<string>();
  const add = (item: FederatedMediaAttachment) => {
    if (!item.url || seen.has(item.url) || result.length >= 8) return;
    seen.add(item.url);
    result.push(item);
  };
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const url = bloggerUrl(attrs.src || "");
    const mime = (knownMimeByUrl[url] || "image/*").toLowerCase();
    if (url && (mime === "image/*" || IMAGE_TYPES.has(mime))) add({ type: "Image", mediaType: mime, url, ...(attrs.alt ? { name: attrs.alt.slice(0, 300) } : {}) });
  }
  // Blogger's native video player is an iframe, not a raw <video> element.
  // Export it only when the exact URL is present in this member's verified media library.
  for (const match of html.matchAll(/<iframe\b([^>]*)>/gi)) {
    const attrs = attributes(match[1] || "");
    const url = bloggerUrl(attrs.src || "");
    if (!url) continue;
    const declaredMime = String(knownMimeByUrl[url] || "").split(";",1)[0].trim().toLowerCase();
    const mime = declaredMime === "video/x-blogger-embed" ? "text/html" : videoMime(url, declaredMime, knownMimeByUrl);
    if (mime) add({ type: "Document", mediaType: mime, url, ...(attrs.title ? { name: attrs.title.slice(0, 300) } : {}) });
  }

  for (const match of html.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video\s*>|<video\b([^>]*)\/>/gi)) {
    const attrs = attributes(match[1] || match[3] || "");
    const poster = bloggerUrl(attrs.poster || "");
    if (poster) add({ type: "Image", mediaType: knownMimeByUrl[poster] || "image/*", url: poster, ...(attrs.title ? { name: attrs.title.slice(0, 300) } : {}) });
    const sources: Array<{ url: string; mime: string; name: string }> = [];
    if (attrs.src) sources.push({ url: attrs.src, mime: attrs.type || "", name: attrs.title || "" });
    for (const source of (match[2] || "").matchAll(/<source\b[^>]*>/gi)) {
      const sourceAttrs = attributes(source[0]);
      if (sourceAttrs.src) sources.push({ url: sourceAttrs.src, mime: sourceAttrs.type || "", name: sourceAttrs.title || attrs.title || "" });
    }
    for (const source of sources) {
      const url = bloggerUrl(source.url);
      if (!url) continue;
      const mime = videoMime(url, source.mime, knownMimeByUrl);
      if (mime) add({ type: "Document", mediaType: mime, url, ...(source.name ? { name: source.name.slice(0, 300) } : {}) });
    }
  }
  return result;
}
