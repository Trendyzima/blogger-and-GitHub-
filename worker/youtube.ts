/**
 * YouTube Data API source adapter.
 *
 * YouTube remains the audiovisual host. This module returns API metadata and
 * canonical watch URLs only; it never downloads, proxies, caches or stores
 * audiovisual bytes or thumbnail files.
 */
export const YOUTUBE_READONLY_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
export const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
export const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";

export type YouTubeVideo = {
  videoId: string;
  canonicalUrl: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string | null;
  privacyStatus: "public";
  embeddable: boolean;
  madeForKids: boolean | null;
};

type YouTubeApi = {
  items?: Array<Record<string, any>>;
  nextPageToken?: string;
  error?: { message?: string; errors?: Array<{ reason?: string }> };
};

const safeText = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max) : "";

export function youtubeVideoUrl(videoId: string): string | null {
  return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? "https://www.youtube.com/watch?v=" + videoId : null;
}

export function normalizeYouTubeVideo(item: Record<string, any>): YouTubeVideo | null {
  const id = safeText(typeof item.id === "string" ? item.id : item.id?.videoId, 32);
  const canonicalUrl = youtubeVideoUrl(id);
  const snippet = item.snippet && typeof item.snippet === "object" ? item.snippet : {};
  const details = item.contentDetails && typeof item.contentDetails === "object" ? item.contentDetails : {};
  const status = item.status && typeof item.status === "object" ? item.status : {};
  if (!canonicalUrl || status.privacyStatus !== "public" || status.embeddable !== true) return null;
  const publishedAt = safeText(snippet.publishedAt, 40);
  if (!publishedAt || !Number.isFinite(Date.parse(publishedAt))) return null;
  const thumbnails = snippet.thumbnails && typeof snippet.thumbnails === "object" ? snippet.thumbnails : {};
  const thumbnail = [thumbnails.maxres, thumbnails.standard, thumbnails.high, thumbnails.medium, thumbnails.default]
    .map((entry: any) => entry?.url)
    .find((value: unknown) => {
      if (typeof value !== "string") return false;
      try { const url = new URL(value); return url.protocol === "https:" && ["i.ytimg.com", "yt3.ggpht.com", "yt3.googleusercontent.com"].includes(url.hostname.toLowerCase()) && !url.username && !url.password; }
      catch { return false; }
    });
  return {
    videoId: id,
    canonicalUrl,
    title: safeText(snippet.title, 100),
    description: safeText(snippet.description, 5000),
    channelId: safeText(snippet.channelId, 64),
    channelTitle: safeText(snippet.channelTitle, 200),
    publishedAt,
    thumbnailUrl: thumbnail ? safeText(thumbnail, 2048) : null,
    privacyStatus: "public",
    embeddable: true,
    madeForKids: typeof status.madeForKids === "boolean" ? status.madeForKids : null,
  };
}

async function apiGet(path: string, token: string, params: Record<string, string>, fetcher: typeof fetch): Promise<YouTubeApi> {
  const url = new URL(YOUTUBE_API_BASE + "/" + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const response = await fetcher(url.href, {
    headers: { authorization: "Bearer " + token, accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.body) throw new Error("YouTube API returned an empty response");
  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > 2 * 1024 * 1024) { await response.body.cancel(); throw new Error("YouTube API response exceeded the safe limit"); }
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 2 * 1024 * 1024) { await reader.cancel(); throw new Error("YouTube API response exceeded the safe limit"); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let body: YouTubeApi;
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes)) as YouTubeApi; }
  catch { throw new Error("YouTube API returned invalid JSON"); }
  if (!response.ok) {
    const reason = safeText(body.error?.errors?.[0]?.reason || body.error?.message, 100);
    throw new Error("YouTube API " + response.status + (reason ? ": " + reason : ""));
  }
  return body;
}

/** Reads only the authorized member's own channel and its uploads playlist. */
export async function discoverMyYouTubeVideos(
  token: string,
  fetcher: typeof fetch = fetch,
  pageLimit = 4,
  startPageToken: string | null = null,
): Promise<{ channelId: string; channelTitle: string; videos: YouTubeVideo[]; checkedVideoIds: string[]; nextPageToken: string | null }> {
  if (!token || token.length > 8192) throw new Error("A valid YouTube OAuth access token is required");
  const channels = await apiGet("channels", token, { part: "snippet,contentDetails", mine: "true", maxResults: "1" }, fetcher);
  const channel = channels.items?.[0];
  const channelId = safeText(channel?.id, 64);
  const channelTitle = safeText(channel?.snippet?.title, 200);
  const uploadsPlaylist = safeText(channel?.contentDetails?.relatedPlaylists?.uploads, 64);
  if (!channelId || !uploadsPlaylist) throw new Error("The authorized Google account has no accessible YouTube channel");
  const videos: YouTubeVideo[] = [];
  const checkedVideoIds: string[] = [];
  let pageToken = safeText(startPageToken, 256);
  const boundedPages = Math.max(1, Math.min(10, Math.floor(pageLimit)));
  for (let page = 0; page < boundedPages; page++) {
    const params: Record<string, string> = { part: "snippet,contentDetails,status", playlistId: uploadsPlaylist, maxResults: "50" };
    if (pageToken) params.pageToken = pageToken;
    const playlist = await apiGet("playlistItems", token, params, fetcher);
    const ids = (playlist.items || []).map(item => safeText(item.contentDetails?.videoId, 32)).filter(id => !!youtubeVideoUrl(id));
    checkedVideoIds.push(...ids);
    if (ids.length) {
      const details = await apiGet("videos", token, { part: "snippet,status", id: ids.join(",") }, fetcher);
      for (const item of details.items || []) {
        const normalized = normalizeYouTubeVideo(item);
        if (normalized && normalized.channelId === channelId) videos.push(normalized);
      }
    }
    const next = safeText(playlist.nextPageToken, 256);
    if (!next || next === pageToken) return { channelId, channelTitle, videos, checkedVideoIds, nextPageToken: null };
    pageToken = next;
  }
  return { channelId, channelTitle, videos, checkedVideoIds, nextPageToken: pageToken || null };
}
