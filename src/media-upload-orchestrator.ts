export type BloggerMediaAsset = {
  id: string;
  blog_id: string;
  media_url: string;
  filename: string;
  mime_type: string;
  bytes: number | null;
  alt_text: string;
  width?: number | null;
  height?: number | null;
  duration_seconds?: number | null;
  created_at?: string;
};
export type BloggerMediaUploadProgress = { phase: "preparing" | "uploading" | "awaiting_blogger" | "verifying"; message: string; percent?: number };
export type BloggerMediaFileMetadata = { name:string; size:number; lastModified:number; type:string };
export type PreparedBloggerMediaUpload = {
  key: string;
  uploadId: string;
  blogId: string;
  postId: string;
  filename: string;
  mediaType: "image" | "video";
  editUrl: string;
  dashboardUrl: string;
  deliveryMode: "mail2blogger" | "blogger_editor";
  file?: File;
  fileMetadata?: BloggerMediaFileMetadata;
  altText?: string;
  indexingStatus?: "indexed" | "pending";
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
const IMAGE_LIMIT = 12 * 1024 * 1024;
type ApiPayload = { error?: string; errorCode?: string; diagnosticCode?: string; indexingStatus?: "indexed" | "pending"; uploadId?: string; uploadStatus?: string; postId?: string | null; dashboardUrl?: string; media?: BloggerMediaAsset | null; retryable?: boolean };
export function validateLocalFile(file: File): "image" | "video" {
  const mediaType = IMAGE_TYPES.has(file.type.toLowerCase()) ? "image" : VIDEO_TYPES.has(file.type.toLowerCase()) ? "video" : null;
  if (!mediaType) throw new TypeError("Choose a JPEG, PNG, GIF, WebP or AVIF photo, or an MP4, WebM or Ogg video.");
  if (!Number.isSafeInteger(file.size) || file.size < 1 || (mediaType === "image" && file.size > IMAGE_LIMIT)) {
    throw new RangeError(mediaType === "image" ? "Images must be 12 MB or smaller." : "Choose a non-empty video file.");
  }
  return mediaType;
}
const DIRECT_BLOGGER_IMAGE_LIMIT = 3 * 1024 * 1024;

async function readImageSignaturePrefix(file: File): Promise<Uint8Array> {
  const reader = file.slice(0, 64 * 1024).stream().getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < 64 * 1024) {
      const part = await reader.read();
      if (part.done) break;
      chunks.push(part.value);
      total += part.value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const prefix = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { prefix.set(chunk, offset); offset += chunk.byteLength; }
  return prefix;
}

export function hasAnimatedContainerSignature(file: File, bytes: Uint8Array): boolean {
  if (file.type === "image/webp") {
    for (let i = 12; i + 4 <= bytes.length; i++) {
      if (bytes[i] === 0x41 && bytes[i + 1] === 0x4e && bytes[i + 2] === 0x49 && bytes[i + 3] === 0x4d) return true;
    }
  }
  if (file.type === "image/avif") {
    for (let i = 8; i + 4 <= Math.min(bytes.length, 4096); i += 1) {
      if (bytes[i] === 0x61 && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x69 && bytes[i + 3] === 0x73) return true;
    }
  }
  return false;
}

/**
 * Mail2Blogger accepts JPEG, PNG and GIF. Static WebP/AVIF are flattened to
 * JPEG locally; PNG/GIF remain byte-identical to preserve alpha/animation.
 * Animated WebP/AVIF are rejected rather than silently losing their frames.
 */
export async function normalizeBloggerImageFile(file: File, altText: string): Promise<File> {
  const mustConvert = file.type === "image/webp" || file.type === "image/avif";
  if (!mustConvert && file.size <= DIRECT_BLOGGER_IMAGE_LIMIT) return file;
  if (!mustConvert && file.type !== "image/jpeg") {
    throw new RangeError("This PNG or GIF is larger than 3 MB. Use a smaller file; Testagram preserves transparency and animation instead of converting it.");
  }
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new Error("This photo format or size needs browser image optimization, which is unavailable here. Choose JPEG, PNG or GIF instead.");
  }
  if (mustConvert && hasAnimatedContainerSignature(file, await readImageSignaturePrefix(file))) {
    throw new TypeError("Animated WebP/AVIF cannot be safely converted without losing frames. Export it as GIF to preserve the animation.");
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const preferredDimension = /avatar/i.test(altText) ? 1024 : 1920;
    const dimensions = Array.from(new Set([preferredDimension, 1600, 1280, 1024, 800].filter(value => value <= preferredDimension)));
    for (const maxDimension of dimensions) {
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Photo optimization is unavailable in this browser.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.8, 0.74, 0.68, 0.62]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob && blob.size > 0 && blob.size <= DIRECT_BLOGGER_IMAGE_LIMIT) {
          const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
          return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
        }
      }
    }
    throw new RangeError("This photo could not be optimized below 3 MB. Choose a smaller photo or resize it before uploading.");
  } finally {
    bitmap.close();
  }
}

function createIdempotencyKey() {
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID().replace(/-/g, "") :
    Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, "0")).join("");
  return "tg_" + id;
}

const idempotencyKeysByFile = new WeakMap<File, Map<string, string>>();

function idempotencyScope(file: File, blogId: string, altText: string): string {
  return JSON.stringify([blogId, altText, file.name, file.size, file.lastModified, file.type]);
}
function idempotencyStorageKey(file: File, blogId: string, altText: string): string {
  return "testagram:blogger-upload:v1:" + encodeURIComponent(idempotencyScope(file, blogId, altText));
}
function readStoredIdempotencyKey(storageKey: string): string {
  try {
    if (typeof sessionStorage === "undefined") return "";
    const value = sessionStorage.getItem(storageKey) || "";
    return /^tg_[A-Za-z0-9_-]{24,64}$/.test(value) ? value : "";
  } catch { return ""; }
}
function writeStoredIdempotencyKey(storageKey: string, value: string): void {
  try { if (typeof sessionStorage !== "undefined") sessionStorage.setItem(storageKey, value); } catch { /* private browsing: retain in memory */ }
}

/**
 * Reuse one key for the same local file metadata, connected blog and alt text
 * across retries and page reloads in the same tab. The server fingerprints
 * actual bytes and rejects metadata collisions rather than treating them as
 * the same upload.
 */
export function getBloggerMediaIdempotencyKey(file: File, blogId: string, altText = ""): string {
  const scope = idempotencyScope(file, blogId, altText);
  const storageKey = idempotencyStorageKey(file, blogId, altText);
  const stored = readStoredIdempotencyKey(storageKey);
  let scopedKeys = idempotencyKeysByFile.get(file);
  if (!scopedKeys) {
    scopedKeys = new Map<string, string>();
    idempotencyKeysByFile.set(file, scopedKeys);
  }
  if (stored) {
    scopedKeys.set(scope, stored);
    return stored;
  }
  const existing = scopedKeys.get(scope);
  if (existing) return existing;
  const key = createIdempotencyKey();
  scopedKeys.set(scope, key);
  writeStoredIdempotencyKey(storageKey, key);
  return key;
}

export function rotateBloggerMediaIdempotencyKey(file: File, blogId: string, altText = ""): string {
  const scope = idempotencyScope(file, blogId, altText);
  const scopedKeys = idempotencyKeysByFile.get(file);
  if (scopedKeys) scopedKeys.delete(scope);
  try { if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(idempotencyStorageKey(file, blogId, altText)); } catch { /* private browsing: memory fallback */ }
  return getBloggerMediaIdempotencyKey(file, blogId, altText);
}
export function rotateBloggerMediaIdempotencyKeyFromMetadata(file:BloggerMediaFileMetadata,blogId:string,altText=""):string{
  const storageKey="testagram:blogger-upload:v1:"+encodeURIComponent(JSON.stringify([blogId,altText,file.name,file.size,file.lastModified,file.type]));
  const key=createIdempotencyKey();
  writeStoredIdempotencyKey(storageKey,key);
  return key;
}
function postBloggerImageForm(url:string,form:FormData,onProgress?:PrepareBloggerMediaOptions["onProgress"]):Promise<{status:number;ok:boolean;data:ApiPayload}>{
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();
  xhr.open("POST",url);
  xhr.withCredentials=true;
  xhr.timeout=120000;
  xhr.upload.onprogress=event=>{
   if(!event.lengthComputable||event.total<=0)return;
   const percent=Math.max(0,Math.min(100,Math.floor(event.loaded/event.total*100)));
   onProgress?.({phase:"uploading",percent,message:"Uploading photo to Testagram securely… "+percent+"%"});
  };
  xhr.onload=()=>{
   let data:ApiPayload={};
   try{data=JSON.parse(xhr.responseText||"{}") as ApiPayload}catch{}
   resolve({status:xhr.status,ok:xhr.status>=200&&xhr.status<300,data});
  };
  xhr.onerror=()=>reject(new Error("Network interrupted while sending the photo. You can safely retry; Testagram checks the existing upload before creating another."));
  xhr.ontimeout=()=>reject(new Error("Photo transfer timed out. Check the upload status before retrying."));
  xhr.send(form);
 });
}
async function readJson(response: Response): Promise<ApiPayload> {
  return response.json().catch(() => ({})) as Promise<ApiPayload>;
}

async function prepareBloggerEditorImageUpload(
  options: PrepareBloggerMediaOptions,
  base: string,
  file: File,
): Promise<PreparedBloggerMediaUpload> {
  const mediaType = "image" as const;
  const key = getBloggerMediaIdempotencyKey(file, options.blogId, options.altText || "");
  const response = await fetch(base + "/api/media/upload-session", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      blogId: options.blogId,
      idempotencyKey: key,
      mediaType,
      mimeType: file.type,
      filename: file.name,
      bytes: file.size,
      altText: options.altText || "",
    }),
  });
  const data = await readJson(response);
  if (!response.ok) throw new Error(data.error || "Blogger image editor session could not be prepared.");
  if (!data.uploadId || !data.dashboardUrl) {
    throw new Error(data.error || "Blogger did not return a recoverable image draft. Check Blogger drafts before retrying.");
  }
  let postId = /^\d{5,30}$/.test(String(data.postId || "")) ? String(data.postId) : "";
  for (let attempt = 0; !postId && attempt < 5; attempt++) {
    options.onProgress?.({ phase: "awaiting_blogger", message: "Blogger is confirming your image draft without creating a duplicate…" });
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, Math.min(1500 * attempt, 5000)));
    const statusResponse = await fetch(base + "/api/media/upload-status?key=" + encodeURIComponent(key) + "&blogId=" + encodeURIComponent(options.blogId), {
      credentials: "include", cache: "no-store",
    });
    const status = await readJson(statusResponse);
    if (!statusResponse.ok && statusResponse.status !== 404) {
      throw new Error(status.error || "Blogger image draft status could not be reconciled.");
    }
    if (status.uploadStatus === "failed") {
      throw new Error(status.error || "Blogger rejected the image draft. Check the selected blog and retry.");
    }
    if (/^\d{5,30}$/.test(String(status.postId || ""))) postId = String(status.postId);
  }
  if (!postId) {
    throw new Error("Blogger has not exposed the exact image draft ID yet. Your session is retained; open Blogger drafts and retry after it appears.");
  }
  options.onProgress?.({ phase: "awaiting_blogger", message: "Blogger image draft confirmed. Finish inserting the photo in Blogger's editor." });
  return {
    key,
    uploadId: data.uploadId,
    blogId: options.blogId,
    postId,
    filename: file.name,
    mediaType,
    editUrl: "https://www.blogger.com/blog/post/edit/" + encodeURIComponent(options.blogId) + "/" + encodeURIComponent(postId),
    dashboardUrl: data.dashboardUrl,
    deliveryMode: "blogger_editor",
    file,
    fileMetadata: { name: file.name, size: file.size, lastModified: file.lastModified, type: file.type },
    altText: options.altText || "",
    indexingStatus: data.indexingStatus === "pending" ? "pending" : "indexed",
  };
}

/**
 * Sends images directly to Blogger through its documented Mail2Blogger
 * email-post feature. Videos remain on the native Blogger-editor route because
 * Google's public Mail2Blogger guidance documents image attachments only.
 */
export async function prepareBloggerMediaUpload(options: PrepareBloggerMediaOptions): Promise<PreparedBloggerMediaUpload> {
  const mediaType = validateLocalFile(options.file);
  if (!/^\d{5,30}$/.test(options.blogId)) throw new TypeError("Choose a valid connected Blogger blog.");
  options.onProgress?.({ phase: "preparing", message: mediaType === "image" ? "Preparing a direct Blogger image upload…" : "Preparing a Blogger video upload session…" });
  const base = options.apiBase.replace(/\/+$/, "");

  if (mediaType === "image") {
    const directMailTypes = new Set(["image/jpeg", "image/png", "image/gif"]);
    const directEligible = directMailTypes.has(options.file.type.toLowerCase()) &&
      options.file.size <= DIRECT_BLOGGER_IMAGE_LIMIT;
    if (!directEligible) {
      options.onProgress?.({ phase: "preparing", message: "Preparing this photo in your own Blogger editor…" });
      return prepareBloggerEditorImageUpload(options, base, options.file);
    }
    const uploadFile = await normalizeBloggerImageFile(options.file, options.altText || "");
    let key = getBloggerMediaIdempotencyKey(uploadFile, options.blogId, options.altText || "");
    const form = new FormData();
    form.set("blogId", options.blogId);
    form.set("idempotencyKey", key);
    form.set("altText", options.altText || "");
    form.set("file", uploadFile, uploadFile.name);
    let response = await postBloggerImageForm(base + "/api/media/upload", form, options.onProgress);
    let data = response.data;
    if (response.status === 409 && data.retryable === true) {
      key = rotateBloggerMediaIdempotencyKey(uploadFile, options.blogId, options.altText || "");
      form.set("idempotencyKey", key);
      response = await postBloggerImageForm(base + "/api/media/upload", form, options.onProgress);
      data = response.data;
    }
    if (!response.ok) {
      if ([412, 415, 503].includes(response.status)) {
        options.onProgress?.({ phase: "preparing", message: "The email-post route is unavailable. Continuing in your own Blogger editor…" });
        return prepareBloggerEditorImageUpload(options, base, uploadFile);
      }
      if (data.retryable === true) rotateBloggerMediaIdempotencyKey(uploadFile, options.blogId, options.altText || "");
      throw new Error(data.error || "Direct Blogger image upload could not be started.");
    }
    if (!data.uploadId) throw new Error("Blogger did not return an upload receipt. Check upload status before retrying.");
    options.onProgress?.({ phase: "awaiting_blogger", message: "Image sent through Blogger's official email-post feature. Waiting for Blogger to save its draft…" });
    return {
      key, uploadId: data.uploadId, blogId: options.blogId, postId: "",
      filename: uploadFile.name, mediaType, editUrl: "", dashboardUrl: "",
      deliveryMode: "mail2blogger", file: uploadFile,
      fileMetadata: { name: uploadFile.name, size: uploadFile.size, lastModified: uploadFile.lastModified, type: uploadFile.type },
      altText: options.altText || "",
    };
  }

  let key = getBloggerMediaIdempotencyKey(options.file, options.blogId, options.altText || "");
  // Video handoff is metadata only: binary bytes are selected and uploaded in Blogger's native editor.
  // A terminally failed session is safe to replace with a fresh idempotency key;
  // ambiguous/in-flight sessions must retain their original key to prevent duplicates.
  const createSession = () => fetch(base + "/api/media/upload-session", {
    method: "POST", credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      blogId: options.blogId, idempotencyKey: key, mediaType, mimeType: options.file.type,
      filename: options.file.name, bytes: options.file.size, altText: options.altText || "",
    }),
  });
  let response = await createSession();
  let data = await readJson(response);
  if (response.status === 409 && data.retryable === true) {
    key = rotateBloggerMediaIdempotencyKey(options.file, options.blogId, options.altText || "");
    response = await createSession();
    data = await readJson(response);
  }
  if (!response.ok) throw new Error(data.error || "Blogger upload session could not be prepared.");
  if (!data.uploadId || !data.dashboardUrl) throw new Error(data.error || "Blogger did not return a recoverable upload session. Check Blogger drafts before retrying.");
  // Blogger can accept a draft while its create response is delayed or incomplete.
  // Reconcile by the same idempotency key until the server proves the exact post ID.
  let postId = /^\d{5,30}$/.test(String(data.postId || "")) ? String(data.postId) : "";
  for (let attempt = 0; !postId && attempt < 5; attempt++) {
    options.onProgress?.({ phase: "awaiting_blogger", message: "Blogger is confirming your exact draft. Checking safely without creating a duplicate…" });
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, Math.min(1500 * attempt, 5000)));
    const statusResponse = await fetch(base + "/api/media/upload-status?key=" + encodeURIComponent(key) + "&blogId=" + encodeURIComponent(options.blogId), {
      credentials: "include", cache: "no-store",
    });
    const status = await readJson(statusResponse);
    if (!statusResponse.ok && statusResponse.status !== 404) throw new Error(status.error || "Blogger draft status could not be reconciled.");
    if (status.uploadStatus === "failed") throw new Error(status.error || "Blogger rejected the draft. Check Blogger and retry after correcting the issue.");
    if (/^\d{5,30}$/.test(String(status.postId || ""))) postId = String(status.postId);
  }
  if (!postId) throw new Error("Blogger has not exposed the exact draft ID yet. Your upload session is retained; open your Blogger drafts, wait briefly, then choose the same file and retry. Testagram will reuse the same request key and will not intentionally create a duplicate.");
  options.onProgress?.({ phase: "awaiting_blogger", message: "Exact Blogger draft confirmed. Complete the original video upload in Blogger's editor." });
  return {
    key, uploadId: data.uploadId, blogId: options.blogId, postId,
    filename: options.file.name, mediaType,
    editUrl: "https://www.blogger.com/blog/post/edit/" + encodeURIComponent(options.blogId) + "/" + encodeURIComponent(postId),
    dashboardUrl: data.dashboardUrl,
    deliveryMode: "blogger_editor", indexingStatus: data.indexingStatus === "pending" ? "pending" : "indexed", file: options.file, fileMetadata:{name:options.file.name,size:options.file.size,lastModified:options.file.lastModified,type:options.file.type}, altText: options.altText || "",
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

  if (pending.deliveryMode === "mail2blogger" || !pending.postId) {
    let verified: BloggerMediaAsset | null = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const response = await fetch(base + "/api/media/upload-status?key=" + encodeURIComponent(pending.key) + "&blogId=" + encodeURIComponent(pending.blogId), {
        credentials: "include", cache: "no-store",
      });
      const data = await readJson(response);
      if (response.status === 429) { await new Promise(resolve => setTimeout(resolve, 2500)); continue; }
      if (!response.ok && response.status !== 404) throw new Error(data.error || "Blogger image upload status could not be checked.");
      if (data.uploadStatus === "failed") {
        if (pending.file) rotateBloggerMediaIdempotencyKey(pending.file, pending.blogId, pending.altText || "");
        else if(pending.fileMetadata) rotateBloggerMediaIdempotencyKeyFromMetadata(pending.fileMetadata,pending.blogId,pending.altText||"");
        if (data.errorCode === "mail2blogger_published_immediately") throw new Error("Blogger published this email instead of saving a draft. Remove or revert that post in Blogger, change Post using email to Save emails as draft posts, then retry with a new upload.");
        throw new Error(data.error || "Blogger did not accept this image upload. Check your Mail2Blogger settings before retrying.");
      }
      if (data.uploadStatus === "verified" && data.media?.id) { verified = data.media; break; }
      if (attempt < 11) await new Promise(resolve => setTimeout(resolve, 2500));
    }
    if (!verified) throw new Error("Blogger is still processing this image. Wait a little, then check again. Do not send the same image again while this upload is pending.");
    const libraryResponse = await fetch(base + "/api/media?blogId=" + encodeURIComponent(pending.blogId), {
      credentials: "include", cache: "no-store",
    });
    const libraryData = await readJson(libraryResponse);
    if (!libraryResponse.ok) throw new Error(libraryData.error || "The verified Blogger media library could not be refreshed.");
    const library = Array.isArray((libraryData as any).media) ? (libraryData as any).media as BloggerMediaAsset[] : [];
    const asset = library.find(item => item.id === verified!.id && item.blog_id === pending.blogId &&
      item.mime_type.startsWith("image/") && /^https:\/\//i.test(item.media_url));
    if (!asset) throw new Error("Blogger verified the upload, but the exact owned image is not visible in the media library yet.");
    return asset;
  }

  const syncResponse = await fetch(base + "/api/media/draft-sync", {
    method: "POST", credentials: "include", headers: { "content-type": "application/json" },
    body: JSON.stringify({ blogId: pending.blogId, postId: pending.postId, status: "DRAFT" }),
  });
  const syncData = await readJson(syncResponse);
  if (!syncResponse.ok) {
    if (syncData.diagnosticCode === "d1_daily_row_write_limit") {
      throw new Error("Blogger has your media in your own blog, but Testagram cannot finish indexing it because D1 has exhausted today's row writes. Do not upload it again. Keep the Blogger draft, publish directly in Blogger if needed, and retry verification after D1 capacity renews.");
    }
    throw new Error(syncData.error || "Blogger media synchronization failed.");
  }
  const syncMedia = (syncData as any).media || {};
  const registered = pending.mediaType === "image" ? syncMedia.registeredImages : syncMedia.registeredVideos;
  const verified = Array.isArray(registered) ? registered.find((item: any) =>
    item.blog_id === pending.blogId && String(item.mime_type || "").startsWith(pending.mediaType + "/") &&
    /^https:\/\//i.test(String(item.media_url || ""))) : null;
  if (!verified?.id) {
    throw new Error("No verified Blogger-hosted " + pending.mediaType + " was found in this saved draft. Insert the file in Blogger, save the draft, and try verification again.");
  }
  const libraryResponse = await fetch(base + "/api/media?blogId=" + encodeURIComponent(pending.blogId), {
    credentials: "include", cache: "no-store",
  });
  const libraryData = await readJson(libraryResponse);
  if (!libraryResponse.ok) throw new Error(libraryData.error || "The verified Blogger media library could not be refreshed.");
  const library = Array.isArray((libraryData as any).media) ? (libraryData as any).media as BloggerMediaAsset[] : [];
  const asset = library.find(item => item.id === verified.id &&
    item.blog_id === pending.blogId && item.mime_type.startsWith(pending.mediaType + "/") &&
    /^https:\/\//i.test(item.media_url));
  if (!asset) throw new Error("The upload is verified, but the exact owned Blogger asset is not visible in this blog's media library yet.");
  return asset;
}
