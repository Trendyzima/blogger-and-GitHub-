/**
 * Blogger has emitted more than one native uploaded-video wrapper over time.
 * Keep frontend discovery and the Worker resolver aligned on both native markers.
 */
export function hasBloggerNativeVideoMarkup(html: string): boolean {
  if (typeof html !== "string" || !html) return false;
  return /<(?:object|iframe|embed|div|video)\b(?=[^>]*\bclass\s*=\s*(["'])[^"']*\b(?:BLOG_video_class|b-hbp-video)\b[^"']*\1)[^>]*>/i.test(html);
}

export function isBloggerNativeVideoUrl(value: string | undefined): boolean {
  if (!value || value.length > 8192) return false;
  try {
    const url = new URL(value);
    const token = url.searchParams.get("token") || "";
    return url.protocol === "https:" &&
      url.hostname.toLowerCase() === "www.blogger.com" &&
      url.pathname === "/video.g" &&
      !url.username && !url.password && !url.port &&
      token.length >= 8 && token.length <= 4096;
  } catch {
    return false;
  }
}

/**
 * Extract the provider-owned player URL from the marked player only.
 * The origin check binds the tokenized embed to the public Blogger post's host.
 */
export function extractBloggerNativeVideoPlayerUrl(html: string, expectedOrigin: string): string | null {
  if (!hasBloggerNativeVideoMarkup(html) || !expectedOrigin) return null;
  const tag = html.match(/<(?:object|iframe|embed|div|video)\b(?=[^>]*\bclass\s*=\s*["'][^"']*\b(?:BLOG_video_class|b-hbp-video)\b)[^>]*>/i)?.[0] || "";
  if (!tag) return null;
  const start = html.indexOf(tag);
  const playerMarkup = tag + (tag.toLowerCase().startsWith("<object") && start >= 0
    ? html.slice(start + tag.length, Math.min(html.length, start + tag.length + 12000))
    : "");
  const attribute = /(?:\bsrc|\bdata|\bvalue)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(playerMarkup);
  const raw = (attribute?.[1] || attribute?.[2] || attribute?.[3] || "")
    .replace(/&amp;/gi, "&").replace(/&#38;/gi, "&");
  if (!raw) return null;
  try {
    const url = new URL(raw, "https://www.blogger.com/");
    if (!isBloggerNativeVideoUrl(url.href)) return null;
    const sourceOrigin = url.searchParams.get("origin") || "";
    if (sourceOrigin && sourceOrigin.toLowerCase() !== expectedOrigin.toLowerCase()) return null;
    return url.href;
  } catch {
    return null;
  }
}
