export type BloggerDraftMediaDiscovery = {
  imageUrls: string[];
  directVideoUrls: string[];
  nativeVideoEmbedUrls: string[];
  truncated: boolean;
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

/** Extract candidate URLs from a standard HTML srcset without trusting descriptors. */
function discoverSrcset(value: string, target: Set<string>): void {
  // Blogger media URLs do not require comma separators inside the URL. Reject
  // malformed candidates individually so one bad entry cannot hide valid media.
  for (const candidate of value.split(",")) {
    const raw = candidate.trim().split(/\s+/, 1)[0];
    if (!raw) continue;
    let url: URL;
    try { url = new URL(decodeAttribute(raw), "https://www.blogger.com/"); } catch { continue; }
    if (isBloggerMediaUrl(url)) target.add(url.href);
  }
}

/**
 * Discover only media references present in a Blogger-owned draft response.
 * This does not download or copy any media bytes.
 */
export function discoverBloggerDraftMedia(content: string, postImages: unknown = []): BloggerDraftMediaDiscovery {
  const imageUrls = new Set<string>();
  const directVideoUrls = new Set<string>();
  const nativeVideoEmbedUrls = new Set<string>();
  if (typeof content !== "string" || content.length > 1_000_000) {
    return { imageUrls: [], directVideoUrls: [], nativeVideoEmbedUrls: [], truncated: true };
  }

  const tags = content.match(/<(?:img|video|source|iframe)\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const tagName = /^<\s*([a-z]+)/i.exec(tag)?.[1]?.toLowerCase();
    const srcMatch = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const raw = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3];
    const srcsetMatch = /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const srcset = srcsetMatch?.[1] ?? srcsetMatch?.[2] ?? srcsetMatch?.[3];
    if ((tagName === "img" || tagName === "source") && srcset) discoverSrcset(srcset, imageUrls);
    if (!raw) continue;
    let url: URL;
    try { url = new URL(decodeAttribute(raw), "https://www.blogger.com/"); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || url.port) continue;

    if (tagName === "img" && isBloggerMediaUrl(url)) {
      imageUrls.add(url.href);
      continue;
    }
    if (tagName === "source" && isBloggerMediaUrl(url) && /\.(?:jpe?g|png|gif|webp|avif)(?:$|[?#])/i.test(url.pathname)) {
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
  let metadataTruncated = Array.isArray(postImages) && postImages.length > 100;
  // Blogger's documented Post resource may also expose image URL metadata.
  // Accept only the same strict Blogger media host family as HTML references.
  if (Array.isArray(postImages)) {
    for (const item of postImages.slice(0, 100)) {
      if (!item || typeof item !== "object" || typeof (item as {url?: unknown}).url !== "string") continue;
      try {
        const url = new URL((item as {url: string}).url);
        if (isBloggerMediaUrl(url)) imageUrls.add(url.href);
      } catch { /* ignore malformed provider metadata */ }
    }
  }
  const allImages = Array.from(imageUrls);
  const allDirectVideos = Array.from(directVideoUrls);
  const allNativeVideos = Array.from(nativeVideoEmbedUrls);
  return {
    imageUrls: allImages.slice(0, 10),
    directVideoUrls: allDirectVideos.slice(0, 4),
    nativeVideoEmbedUrls: allNativeVideos.slice(0, 4),
    truncated: metadataTruncated || allImages.length > 10 || allDirectVideos.length > 4 || allNativeVideos.length > 4,
  };
}

export type BloggerUploadCandidateDiscovery = { urls: string[]; truncated: boolean };

/**
 * Find the single media reference associated with a one-file upload draft.
 * Image srcset variants are deliberately ignored in favor of each img's src;
 * otherwise one photo can look like several different assets. Multiple
 * independent media references are ambiguous and must never verify one job.
 */
export function discoverBloggerUploadCandidates(
  content: string,
  postImages: unknown,
  kind: "image" | "video",
): BloggerUploadCandidateDiscovery {
  if (typeof content !== "string" || content.length > 1_000_000) {
    return { urls: [], truncated: true };
  }
  if (kind === "image") {
    const urls = new Set<string>();
    const tags = content.match(/<img\\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const match = /\\bsrc\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/i.exec(tag);
      const raw = match?.[1] ?? match?.[2] ?? match?.[3];
      if (!raw) continue;
      try {
        const url = new URL(decodeAttribute(raw), "https://www.blogger.com/");
        if (isBloggerMediaUrl(url)) urls.add(url.href);
      } catch { /* ignore malformed provider references */ }
    }
    let metadataTruncated = Array.isArray(postImages) && postImages.length > 100;
    if (!urls.size && Array.isArray(postImages)) {
      for (const item of postImages.slice(0, 100)) {
        if (!item || typeof item !== "object" || typeof (item as {url?: unknown}).url !== "string") continue;
        try {
          const url = new URL((item as {url: string}).url);
          if (isBloggerMediaUrl(url)) urls.add(url.href);
        } catch { /* ignore malformed provider metadata */ }
      }
    }
    const all = Array.from(urls);
    return { urls: all.slice(0, 10), truncated: metadataTruncated || all.length > 10 };
  }
  const discovered = discoverBloggerDraftMedia(content);
  const all = [...discovered.directVideoUrls, ...discovered.nativeVideoEmbedUrls];
  return { urls: all.slice(0, 8), truncated: discovered.truncated || all.length > 8 };
}
