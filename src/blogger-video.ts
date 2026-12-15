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
