/**
 * Owner-scoped YouTube resumable video upload protocol.
 * Video bytes pass through bounded browser -> Worker chunks -> YouTube.
 * D1 stores only encrypted resumable session capabilities and upload metadata.
 */
export const YOUTUBE_UPLOAD_ENDPOINT = "https://www.googleapis.com/upload/youtube/v3/videos";
export const YOUTUBE_DATA_API = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;
export const YOUTUBE_UPLOAD_MAX_BYTES = 2 * 1024 * 1024 * 1024;
const YOUTUBE_SESSION_HOST = "www.googleapis.com";

export type YouTubePrivacy = "public" | "unlisted" | "private";
export type YouTubeUploadMetadata = {
  title: string;
  description: string;
  privacyStatus: YouTubePrivacy;
  madeForKids: boolean;
};

export function validateYouTubeUploadMetadata(value: unknown): YouTubeUploadMetadata | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (typeof input.title !== "string" || typeof input.description !== "string") return null;
  const title = input.title.trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 100);
  const description = input.description.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, 5000);
  const privacyStatus = input.privacyStatus;
  if (title.length < 1 || !["public", "unlisted", "private"].includes(String(privacyStatus))) return null;
  if (input.madeForKids !== undefined && typeof input.madeForKids !== "boolean") return null;
  return { title, description, privacyStatus: privacyStatus as YouTubePrivacy, madeForKids: input.madeForKids === true };
}

export function isSafeYouTubeResumableSessionUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === YOUTUBE_SESSION_HOST &&
      url.pathname === "/upload/youtube/v3/videos" && !url.username && !url.password &&
      !url.hash && !!url.searchParams.get("upload_id");
  } catch { return false; }
}

export async function createYouTubeResumableSession(args: {
  accessToken: string;
  channelId: string;
  metadata: YouTubeUploadMetadata;
  mimeType: string;
  totalBytes: number;
  fetcher?: typeof fetch;
}): Promise<string> {
  if (!args.accessToken || !/^[A-Za-z0-9_-]{10,64}$/.test(args.channelId)) throw new TypeError("A valid member-owned YouTube channel is required");
  if (!/^video\/(mp4|webm|quicktime|3gpp|3gpp2)$/.test(args.mimeType)) throw new TypeError("Choose an MP4, WebM or QuickTime video");
  if (!Number.isSafeInteger(args.totalBytes) || args.totalBytes < 1 || args.totalBytes > YOUTUBE_UPLOAD_MAX_BYTES) throw new RangeError("Video must be between 1 byte and 2 GB");
  const fetcher = args.fetcher || fetch;
  const url = new URL(YOUTUBE_UPLOAD_ENDPOINT);
  url.searchParams.set("uploadType", "resumable");
  url.searchParams.set("part", "snippet,status");
  const response = await fetcher(url.href, {
    method: "POST",
    headers: {
      authorization: "Bearer " + args.accessToken,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-length": String(args.totalBytes),
      "x-upload-content-type": args.mimeType,
    },
    body: JSON.stringify({
      snippet: { title: args.metadata.title, description: args.metadata.description },
      status: { privacyStatus: args.metadata.privacyStatus, selfDeclaredMadeForKids: args.metadata.madeForKids },
    }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error("YouTube could not create a resumable upload session (HTTP " + response.status + ")");
  const location = response.headers.get("location") || "";
  if (!isSafeYouTubeResumableSessionUrl(location)) throw new Error("YouTube returned an invalid resumable upload session");
  return location;
}

export type YouTubeChunkResult =
  | { complete: false; acknowledgedBytes: number }
  | { complete: true; videoId: string };

export async function sendYouTubeResumableChunk(args: {
  sessionUrl: string;
  accessToken: string;
  contentRange: string;
  contentLength: number;
  body: ReadableStream<Uint8Array>;
  fetcher?: typeof fetch;
}): Promise<YouTubeChunkResult> {
  if (!isSafeYouTubeResumableSessionUrl(args.sessionUrl)) throw new TypeError("Invalid YouTube resumable session");
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(args.contentRange);
  if (!match) throw new TypeError("Invalid video Content-Range");
  const start = Number(match[1]), end = Number(match[2]), total = Number(match[3]);
  if (![start, end, total].every(Number.isSafeInteger) || start < 0 || end < start || total <= end ||
      end - start + 1 !== args.contentLength || args.contentLength > YOUTUBE_UPLOAD_CHUNK_BYTES ||
      (end + 1 < total && args.contentLength % (256 * 1024) !== 0)) {
    throw new RangeError("Video chunk size or byte range is invalid");
  }
  const response = await (args.fetcher || fetch)(args.sessionUrl, {
    method: "PUT",
    headers: {
      authorization: "Bearer " + args.accessToken,
      "content-type": "application/octet-stream",
      "content-length": String(args.contentLength),
      "content-range": args.contentRange,
    },
    body: args.body,
    redirect: "error",
  });
  if (response.status === 308) {
    const range = response.headers.get("range");
    const acknowledgedBytes = range ? (() => {
      const found = /^bytes=0-(\d+)$/.exec(range);
      return found ? Number(found[1]) + 1 : 0;
    })() : 0;
    if (!Number.isSafeInteger(acknowledgedBytes) || acknowledgedBytes < 0 || acknowledgedBytes > total) {
      throw new Error("YouTube returned an invalid resumable upload offset");
    }
    return { complete: false, acknowledgedBytes };
  }
  if (response.status !== 200 && response.status !== 201) {
    await response.body?.cancel().catch(() => {});
    throw new Error("YouTube video chunk was rejected (HTTP " + response.status + ")");
  }
  const text = await response.text();
  if (text.length > 128 * 1024) throw new Error("YouTube upload response exceeded the safe limit");
  let data: any;
  try { data = JSON.parse(text); } catch { throw new Error("YouTube returned invalid upload completion data"); }
  const videoId = typeof data?.id === "string" ? data.id : "";
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error("YouTube did not confirm a valid uploaded video ID");
  return { complete: true, videoId };
}

export async function inspectYouTubeUploadedVideo(args: {
  accessToken: string;
  videoId: string;
  expectedChannelId: string;
  fetcher?: typeof fetch;
}): Promise<{ state: "processing" | "succeeded" | "failed"; title: string; description: string; channelTitle: string; publishedAt: string; thumbnailUrl: string | null; privacyStatus: YouTubePrivacy; embeddable: boolean; madeForKids: boolean | null }> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(args.videoId)) throw new TypeError("Invalid uploaded video ID");
  const url = new URL(YOUTUBE_DATA_API + "/videos");
  url.searchParams.set("part", "snippet,status,processingDetails");
  url.searchParams.set("id", args.videoId);
  const response = await (args.fetcher || fetch)(url.href, {
    headers: { authorization: "Bearer " + args.accessToken, accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("YouTube video verification failed (HTTP " + response.status + ")");
  const raw = await response.text();
  if (raw.length > 256 * 1024) throw new Error("YouTube verification response exceeded the safe limit");
  const data = JSON.parse(raw);
  const item = data?.items?.[0];
  if (!item || item.snippet?.channelId !== args.expectedChannelId) throw new Error("Uploaded video does not belong to the connected member channel");
  const processing = item.processingDetails?.processingStatus;
  const upload = item.status?.uploadStatus;
  if (processing === "failed" || processing === "terminated" || upload === "failed" || upload === "rejected") {
    return { state: "failed", title: "", description: "", channelTitle: "", publishedAt: "", thumbnailUrl: null, privacyStatus: "private", embeddable: false, madeForKids: null };
  }
  if (processing !== "succeeded" || upload !== "processed") {
    return { state: "processing", title: "", description: "", channelTitle: "", publishedAt: "", thumbnailUrl: null, privacyStatus: item.status?.privacyStatus || "private", embeddable: item.status?.embeddable === true, madeForKids: typeof item.status?.madeForKids === "boolean" ? item.status.madeForKids : null };
  }
  const privacyStatus = item.status?.privacyStatus;
  if (!["public", "unlisted", "private"].includes(privacyStatus)) throw new Error("YouTube returned an invalid privacy status");
  const publishedAt = typeof item.snippet?.publishedAt === "string" && Number.isFinite(Date.parse(item.snippet.publishedAt)) ? item.snippet.publishedAt : new Date().toISOString();
  const thumbnails = item.snippet?.thumbnails || {};
  const thumbnailUrl = [thumbnails.maxres, thumbnails.standard, thumbnails.high, thumbnails.medium, thumbnails.default]
    .map((v: any) => v?.url).find((v: unknown) => {
      if (typeof v !== "string") return false;
      try { const u = new URL(v); return u.protocol === "https:" && ["i.ytimg.com", "yt3.ggpht.com", "yt3.googleusercontent.com"].includes(u.hostname); } catch { return false; }
    }) || null;
  return {
    state: "succeeded",
    title: String(item.snippet?.title || "").slice(0, 100),
    description: String(item.snippet?.description || "").slice(0, 5000),
    channelTitle: String(item.snippet?.channelTitle || "").slice(0, 200),
    publishedAt,
    thumbnailUrl,
    privacyStatus,
    embeddable: item.status?.embeddable === true,
    madeForKids: typeof item.status?.madeForKids === "boolean" ? item.status.madeForKids : null,
  };
}
