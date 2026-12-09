export type BloggerDraftMediaDiscovery = {
  imageUrls: string[];
  directVideoUrls: string[];
  nativeVideoEmbedUrls: string[];
};

function isBloggerMediaUrl(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    (host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") ||
     host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com"));
}

function decodeAttribute(value: string): string {
  return value.replace(/&amp;/gi, "&").replace(/&#x2f;/gi, "/").replace(/&#47;/gi, "/").trim();
}

/**
 * Discover only media references present in a Blogger-owned draft response.
 * This does not download or copy any media bytes.
 */
export function discoverBloggerDraftMedia(content: string): BloggerDraftMediaDiscovery {
  const imageUrls = new Set<string>();
  const directVideoUrls = new Set<string>();
  const nativeVideoEmbedUrls = new Set<string>();
  if (typeof content !== "string" || content.length > 1_000_000) {
    return { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [] };
  }

  const tags = content.match(/<(?:img|video|source|iframe)\b[^>]{0,8192}>/gi) || [];
  for (const tag of tags) {
    const tagName = /^<\s*([a-z]+)/i.exec(tag)?.[1]?.toLowerCase();
    const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const raw = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3];
    if (!raw) continue;
    let url: URL;
    try { url = new URL(decodeAttribute(raw), "https://www.blogger.com/"); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || url.port) continue;

    if (tagName === "img" && isBloggerMediaUrl(url)) {
      imageUrls.add(url.href);
      continue;
    }
    if (tagName === "iframe" && url.hostname.toLowerCase() === "www.blogger.com" &&
        url.pathname === "/video.g" && (url.searchParams.get("token") || "").length >= 8) {
      nativeVideoEmbedUrls.add(url.href);
      continue;
    }
    if ((tagName === "video" || tagName === "source") && isBloggerMediaUrl(url)) {
      directVideoUrls.add(url.href);
    }
  }
  return {
    imageUrls: Array.from(imageUrls).slice(0, 10),
    directVideoUrls: Array.from(directVideoUrls).slice(0, 4),
    nativeVideoEmbedUrls: Array.from(nativeVideoEmbedUrls).slice(0, 4),
  };
}
