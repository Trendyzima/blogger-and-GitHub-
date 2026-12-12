export type BloggerMediaAsset = {
  id: string;
  blog_id: string;
  media_url: string;
  filename: string;
  mime_type: string;
  bytes: number | null;
  alt_text: string;
  created_at?: string;
};
export type BloggerMediaProgress = {
  loaded: number;
  total: number;
  percent: number;
  phase: "preparing" | "uploading" | "verifying";
};
export type BloggerMediaUploadOptions = {
  apiBase: string;
  blogId: string;
  file: File;
  altText?: string;
  signal?: AbortSignal;
  onProgress?: (progress: BloggerMediaProgress) => void;
};
export type BloggerMediaBatchOptions = Omit<BloggerMediaUploadOptions, "file" | "onProgress"> & {
  files: File[];
  concurrency?: number;
  onProgress?: (index: number, file: File, progress: BloggerMediaProgress) => void;
};
type ApiPayload = { error?: string; uploadId?: string; uploadStatus?: string; media?: BloggerMediaAsset | null; uploadUrl?: string };
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/ogg"]);
const IMAGE_LIMIT = 15 * 1024 * 1024;
const VIDEO_LIMIT = 25 * 1024 * 1024;
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new DOMException("Upload cancelled", "AbortError"));
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("Upload cancelled", "AbortError")); }, { once: true });
});
function assertSupportedFile(file: File): "image" | "video" {
  const kind = IMAGE_TYPES.has(file.type) ? "image" : VIDEO_TYPES.has(file.type) ? "video" : null;
  if (!kind) throw new TypeError("Choose a JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or Ogg file.");
  const limit = kind === "image" ? IMAGE_LIMIT : VIDEO_LIMIT;
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > limit) {
    throw new RangeError(kind === "image" ? "Images must be 15 MB or smaller." : "Videos must be 25 MB or smaller.");
  }
  return kind;
}
function randomUploadKey() {
  const random = typeof crypto.randomUUID === "function" ? crypto.randomUUID().replace(/-/g, "") : Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");
  return "tg_" + random;
}
async function requestJson(url: string, init: RequestInit): Promise<{ response: Response; data: ApiPayload }> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({})) as ApiPayload;
  return { response, data };
}
function sendFile(apiBase: string, key: string, file: File, onProgress?: BloggerMediaUploadOptions["onProgress"], signal?: AbortSignal): Promise<ApiPayload> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const base = apiBase.replace(/\/+$/, "");
    xhr.open("POST", base + "/api/media/upload?key=" + encodeURIComponent(key), true);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = event => onProgress?.({
      loaded: event.loaded,
      total: event.lengthComputable ? event.total : file.size,
      percent: Math.min(99, Math.round((event.loaded / (event.lengthComputable ? event.total : file.size)) * 100)),
      phase: "uploading",
    });
    xhr.onload = () => {
      let data: ApiPayload = {};
      try { data = JSON.parse(xhr.responseText || "{}") as ApiPayload; } catch { /* handled below */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || "Blogger rejected the media upload (HTTP " + xhr.status + ")."));
    };
    xhr.onerror = () => reject(new Error("The media upload connection failed. Check your connection and upload status before retrying."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    if (signal?.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return; }
    const abort = () => xhr.abort();
    signal?.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal?.removeEventListener("abort", abort);
    xhr.send(file);
  });
}
async function waitForVerifiedAsset(apiBase: string, key: string, signal?: AbortSignal): Promise<BloggerMediaAsset> {
  const base = apiBase.replace(/\/+$/, "");
  const started = Date.now();
  let delay = 650;
  while (Date.now() - started < 60_000) {
    if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
    const { response, data } = await requestJson(base + "/api/media/upload-status?key=" + encodeURIComponent(key), {
      credentials: "include", cache: "no-store", signal,
    });
    if (response.ok && data.uploadStatus === "verified" && data.media?.id && /^https:\/\//i.test(data.media.media_url)) return data.media;
    if (data.uploadStatus === "failed") throw new Error(data.error || "Blogger could not store this media file.");
    if (data.uploadStatus === "awaiting_blogger_editor_upload") throw new Error("This upload session belongs to the older Blogger draft workflow. Start a new upload.");
    if (!response.ok && response.status !== 404 && response.status !== 429 && response.status < 500) throw new Error(data.error || "Blogger media status could not be checked.");
    onProgressVerifying();
    await sleep(delay, signal);
    delay = Math.min(3500, Math.round(delay * 1.45));
  }
  throw new Error("The file was sent to Blogger, but verification is still pending. Check the media library before retrying to avoid duplicate uploads.");
  function onProgressVerifying() { /* keep the poll loop side-effect free */ }
}
export async function uploadBloggerMedia(options: BloggerMediaUploadOptions): Promise<BloggerMediaAsset> {
  const { apiBase, blogId, file, signal, onProgress } = options;
  const mediaType = assertSupportedFile(file);
  if (!/^\d{5,30}$/.test(blogId)) throw new TypeError("Choose a valid connected Blogger blog.");
  if (signal?.aborted) throw new DOMException("Upload cancelled", "AbortError");
  onProgress?.({ loaded: 0, total: file.size, percent: 0, phase: "preparing" });
  const key = randomUploadKey();
  const base = apiBase.replace(/\/+$/, "");
  const session = await requestJson(base + "/api/media/upload-session", {
    method: "POST", credentials: "include", headers: { "content-type": "application/json" }, signal,
    body: JSON.stringify({
      blogId, idempotencyKey: key, mediaType, mimeType: file.type, filename: file.name,
      bytes: file.size, altText: options.altText || "",
    }),
  });
  if (!session.response.ok) throw new Error(session.data.error || "A Blogger upload session could not be created.");
  if (session.data.uploadStatus === "verified" && session.data.media?.id) return session.data.media;
  if (session.data.uploadStatus !== "ready_for_upload") throw new Error(session.data.error || "Blogger did not prepare a direct upload session. Start a new upload.");
  onProgress?.({ loaded: 0, total: file.size, percent: 0, phase: "uploading" });
  await sendFile(base, key, file, onProgress, signal);
  onProgress?.({ loaded: file.size, total: file.size, percent: 100, phase: "verifying" });
  return waitForVerifiedAsset(base, key, signal);
}
export async function uploadBloggerMediaBatch(options: BloggerMediaBatchOptions): Promise<BloggerMediaAsset[]> {
  const files = options.files.slice();
  if (!files.length) return [];
  const concurrency = Math.max(1, Math.min(3, Math.floor(options.concurrency || 2)));
  const results = new Array<BloggerMediaAsset>(files.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, files.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= files.length) return;
      const file = files[index];
      results[index] = await uploadBloggerMedia({
        apiBase: options.apiBase, blogId: options.blogId, file, altText: options.altText,
        signal: options.signal,
        onProgress: progress => options.onProgress?.(index, file, progress),
      });
    }
  });
  await Promise.all(workers);
  return results;
}
