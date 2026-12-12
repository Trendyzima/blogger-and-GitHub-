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
export type BloggerMediaUploadProgress = { phase: "preparing" | "awaiting_blogger" | "verifying"; message: string };
export type PreparedBloggerMediaUpload = {
  key: string;
  uploadId: string;
  blogId: string;
  postId: string;
  filename: string;
  mediaType: "image" | "video";
  editUrl: string;
  dashboardUrl: string;
};
export type PrepareBloggerMediaOptions = {
  apiBase: string;
  blogId: string;
  file: File;
  altText?: string;
  onProgress?: (progress: BloggerMediaUploadProgress) => void;
};
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/ogg"]);
const IMAGE_LIMIT = 15 * 1024 * 1024;
const VIDEO_LIMIT = 25 * 1024 * 1024;
type ApiPayload = { error?: string; uploadId?: string; uploadStatus?: string; postId?: string | null; dashboardUrl?: string; media?: BloggerMediaAsset | null };
function validateLocalFile(file: File): "image" | "video" {
  const mediaType = IMAGE_TYPES.has(file.type) ? "image" : VIDEO_TYPES.has(file.type) ? "video" : null;
  if (!mediaType) throw new TypeError("Choose a JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or Ogg file.");
  const limit = mediaType === "image" ? IMAGE_LIMIT : VIDEO_LIMIT;
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > limit) {
    throw new RangeError(mediaType === "image" ? "Images must be 15 MB or smaller." : "Videos must be 25 MB or smaller.");
  }
  return mediaType;
}
function createIdempotencyKey() {
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID().replace(/-/g, "") :
    Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");
  return "tg_" + id;
}

const idempotencyKeysByFile = new WeakMap<File, Map<string, string>>();

/**
 * Reuse one key for retries of the same immutable File, Blogger blog and alt
 * text. A different file or changed request metadata receives a new key.
 */
export function getBloggerMediaIdempotencyKey(file: File, blogId: string, altText = ""): string {
  let scopedKeys = idempotencyKeysByFile.get(file);
  if (!scopedKeys) {
    scopedKeys = new Map<string, string>();
    idempotencyKeysByFile.set(file, scopedKeys);
  }
  const scope = JSON.stringify([blogId, altText]);
  const existing = scopedKeys.get(scope);
  if (existing) return existing;
  const key = createIdempotencyKey();
  scopedKeys.set(scope, key);
  return key;
}
async function readJson(response: Response): Promise<ApiPayload> {
  return response.json().catch(() => ({})) as Promise<ApiPayload>;
}
/**
 * Starts the supported Blogger-native upload workflow.
 *
 * Blogger API v3's posts.insert discovery entry does not declare media upload
 * support. This function intentionally sends metadata only; the member uploads
 * the selected file in Blogger's own editor, then returns to Testagram to verify it.
 */
export async function prepareBloggerMediaUpload(options: PrepareBloggerMediaOptions): Promise<PreparedBloggerMediaUpload> {
  const mediaType = validateLocalFile(options.file);
  if (!/^\d{5,30}$/.test(options.blogId)) throw new TypeError("Choose a valid connected Blogger blog.");
  options.onProgress?.({ phase: "preparing", message: "Preparing a secure Blogger upload session…" });
  const key = getBloggerMediaIdempotencyKey(options.file, options.blogId, options.altText || "");
  const base = options.apiBase.replace(/\/+$/, "");
  const response = await fetch(base + "/api/media/upload-session", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      blogId: options.blogId, idempotencyKey: key, mediaType, mimeType: options.file.type,
      filename: options.file.name, bytes: options.file.size, altText: options.altText || "",
    }),
  });
  const data = await readJson(response);
  if (!response.ok) throw new Error(data.error || "Blogger upload session could not be prepared.");
  if (!data.uploadId || !data.postId || !data.dashboardUrl) throw new Error(data.error || "Blogger did not confirm the upload draft. Check Blogger drafts before retrying.");
  options.onProgress?.({ phase: "awaiting_blogger", message: "Upload session ready. Complete the file upload in Blogger's editor." });
  return {
    key, uploadId: data.uploadId, blogId: options.blogId, postId: String(data.postId),
    filename: options.file.name, mediaType,
    editUrl: "https://www.blogger.com/blog/post/edit/" + encodeURIComponent(options.blogId) + "/" + encodeURIComponent(String(data.postId)),
    dashboardUrl: data.dashboardUrl,
  };
}
/**
 * Synchronizes the selected Blogger post and returns only an owned, verified Blogger-hosted asset.
 * A local preview or a prepared draft is never an asset.
 */
export async function verifyBloggerMediaUpload(
  apiBase: string,
  pending: PreparedBloggerMediaUpload,
  onProgress?: (progress: BloggerMediaUploadProgress) => void,
): Promise<BloggerMediaAsset> {
  const base = apiBase.replace(/\/+$/, "");
  onProgress?.({ phase: "verifying", message: "Checking Blogger storage and verifying the saved media…" });
  const syncResponse = await fetch(base + "/api/media/draft-sync", {
    method: "POST", credentials: "include", headers: { "content-type": "application/json" },
    body: JSON.stringify({ blogId: pending.blogId, postId: pending.postId, status: "DRAFT" }),
  });
  const syncData = await readJson(syncResponse);
  if (!syncResponse.ok) throw new Error(syncData.error || "Blogger media synchronization failed.");
  const statusResponse = await fetch(base + "/api/media/upload-status?key=" + encodeURIComponent(pending.key), {
    credentials: "include", cache: "no-store",
  });
  const statusData = await readJson(statusResponse);
  if (!statusResponse.ok || statusData.uploadStatus !== "verified" || !statusData.media?.id) {
    throw new Error("No verified Blogger-hosted " + pending.mediaType + " was found in this saved draft. Insert the file in Blogger, save the draft, and try verification again.");
  }
  const libraryResponse = await fetch(base + "/api/media?blogId=" + encodeURIComponent(pending.blogId), {
    credentials: "include", cache: "no-store",
  });
  const libraryData = await readJson(libraryResponse);
  if (!libraryResponse.ok) throw new Error(libraryData.error || "The verified Blogger media library could not be refreshed.");
  const library = Array.isArray((libraryData as any).media) ? (libraryData as any).media as BloggerMediaAsset[] : [];
  const asset = library.find(item => item.id === statusData.media?.id &&
    item.blog_id === pending.blogId && item.mime_type.startsWith(pending.mediaType + "/") &&
    /^https:\/\//i.test(item.media_url));
  if (!asset) throw new Error("The upload is verified, but the exact owned Blogger asset is not visible in this blog's media library yet.");
  return asset;
}
