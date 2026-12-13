/**
 * Fediverse-to-Blogger media ingestion primitives.
 *
 * This module deliberately stores no binary data. It validates and classifies
 * remote attachments before a caller transfers supported image bytes to the
 * authenticated Mail2Blogger bridge. Unsupported provider paths remain pending;
 * they must never fall back to Cloudflare object storage.
 */
export type FederatedAttachmentType = "Image" | "Video" | "Audio" | "Document";
export type FederatedMediaClass = "image" | "video" | "audio" | "document";
export type FederatedMediaDestination =
  | "blogger_mail2blogger"
  | "blogger_native_editor"
  | "google_hosted_pending"
  | "unsupported";
export type FederatedMediaPlanStatus =
  | "ready_for_blogger_upload"
  | "awaiting_native_editor"
  | "awaiting_external_host"
  | "unsupported"
  | "blocked";

export interface NormalizedFederatedAttachment {
  type: FederatedAttachmentType;
  mediaType: string;
  url: string;
  name: string;
}

export interface FederatedMediaPlan {
  mediaClass: FederatedMediaClass;
  destination: FederatedMediaDestination;
  status: FederatedMediaPlanStatus;
  reason: string;
}

export interface FederatedMediaPolicyContext {
  visibility: "public" | "followers" | "private" | "unknown";
  deleted?: boolean;
  blocked?: boolean;
  moderated?: boolean;
  rightsConfirmed: boolean;
}

export const BLOGGER_MAIL2BLOGGER_MAX_BYTES = 3 * 1024 * 1024;
export const BLOGGER_MAIL2BLOGGER_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif"
]);

const VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/ogg"]);
const AUDIO_TYPES = new Set([
  "audio/mpeg", "audio/mp3", "audio/mp4", "audio/aac", "audio/ogg",
  "audio/opus", "audio/wav", "audio/webm", "audio/flac"
]);
const DOCUMENT_TYPES = new Set([
  "application/pdf", "text/plain", "application/epub+zip",
  "application/rtf", "application/vnd.oasis.opendocument.text"
]);

function normalizedMime(value: unknown): string {
  return typeof value === "string"
    ? value.split(";", 1)[0].trim().toLowerCase().slice(0, 120)
    : "";
}

/**
 * Only accept ordinary public DNS hostnames over HTTPS. Reject IP literals,
 * credentials, nonstandard ports and local/reserved host suffixes. Callers
 * must additionally use redirect:"error"; never follow a remote redirect.
 */
export function validateFederatedMediaUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 4096) {
    throw new TypeError("Invalid Fediverse media URL");
  }
  let url: URL;
  try { url = new URL(value); } catch { throw new TypeError("Invalid Fediverse media URL"); }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password ||
      (url.port && url.port !== "443") || !host || host.includes(":") ||
      host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      host.endsWith(".test") || host.endsWith(".invalid") ||
      host.endsWith(".onion") || /^\d+(?:\.\d+){3}$/.test(host) ||
      !host.includes(".")) {
    throw new TypeError("Unsafe Fediverse media URL");
  }
  url.hash = "";
  return url.href;
}

export function normalizeFederatedAttachment(value: unknown): NormalizedFederatedAttachment {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Invalid ActivityPub attachment");
  }
  const item = value as Record<string, unknown>;
  if (!["Image", "Video", "Audio", "Document"].includes(String(item.type))) {
    throw new TypeError("Unsupported ActivityPub attachment type");
  }
  const urlValue = typeof item.url === "string"
    ? item.url
    : item.url && typeof item.url === "object" && !Array.isArray(item.url)
      ? String((item.url as Record<string, unknown>).href || "")
      : "";
  const mediaType = normalizedMime(item.mediaType);
  if (!mediaType) throw new TypeError("Fediverse attachment is missing its media type");
  const url = validateFederatedMediaUrl(urlValue);
  const name = typeof item.name === "string" ? item.name.trim().slice(0, 300) : "";
  return {
    type: item.type as FederatedAttachmentType,
    mediaType,
    url,
    name
  };
}

export function classifyFederatedMedia(attachment: NormalizedFederatedAttachment): FederatedMediaClass {
  if (attachment.mediaType.startsWith("image/") || attachment.type === "Image") return "image";
  if (attachment.mediaType.startsWith("video/") || attachment.type === "Video") return "video";
  if (attachment.mediaType.startsWith("audio/") || attachment.type === "Audio") return "audio";
  return "document";
}

/**
 * Public, non-deleted media may only be re-hosted after an explicit rights
 * confirmation by the importing member. Blogger is public hosting: private,
 * followers-only, blocked and moderated material is never copied there.
 */
export function planFederatedMediaImport(
  attachment: NormalizedFederatedAttachment,
  context: FederatedMediaPolicyContext
): FederatedMediaPlan {
  const mediaClass = classifyFederatedMedia(attachment);
  if (context.visibility !== "public" || context.deleted || context.blocked || context.moderated) {
    return { mediaClass, destination: "unsupported", status: "blocked", reason: "Media is not eligible for public re-hosting." };
  }
  if (!context.rightsConfirmed) {
    return { mediaClass, destination: "unsupported", status: "blocked", reason: "The importing member has not confirmed redistribution rights." };
  }
  if (mediaClass === "image" && BLOGGER_MAIL2BLOGGER_IMAGE_TYPES.has(attachment.mediaType)) {
    return { mediaClass, destination: "blogger_mail2blogger", status: "ready_for_blogger_upload", reason: "Supported Blogger Mail2Blogger image format." };
  }
  if (mediaClass === "video" && VIDEO_TYPES.has(attachment.mediaType)) {
    return { mediaClass, destination: "blogger_native_editor", status: "awaiting_native_editor", reason: "Blogger video ingestion requires its supported native editor workflow." };
  }
  if (mediaClass === "audio" || mediaClass === "document" ||
      (mediaClass === "image" && !BLOGGER_MAIL2BLOGGER_IMAGE_TYPES.has(attachment.mediaType))) {
    return { mediaClass, destination: "google_hosted_pending", status: "awaiting_external_host", reason: "No verified direct Blogger binary-ingestion route exists for this format." };
  }
  return { mediaClass, destination: "unsupported", status: "unsupported", reason: "No approved storage provider is configured for this media format." };
}

export function bloggerImageSignatureMatches(mimeType: string, bytes: Uint8Array): boolean {
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") return bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mimeType === "image/gif") {
    const header = new TextDecoder().decode(bytes.subarray(0, 6));
    return header === "GIF87a" || header === "GIF89a";
  }
  return false;
}

/**
 * Fetch only the formats currently supported by the verified Mail2Blogger
 * image bridge. Streaming byte limits are enforced even if Content-Length is
 * absent or dishonest. Redirects are rejected to prevent redirect-based SSRF.
 */
export async function fetchBloggerImportImage(
  attachment: NormalizedFederatedAttachment,
  fetcher: typeof fetch = fetch,
  maxBytes = BLOGGER_MAIL2BLOGGER_MAX_BYTES
): Promise<Uint8Array> {
  if (!BLOGGER_MAIL2BLOGGER_IMAGE_TYPES.has(attachment.mediaType)) {
    throw new TypeError("This image format is not supported by the Blogger image bridge");
  }
  const url = validateFederatedMediaUrl(attachment.url);
  const response = await fetcher(url, {
    method: "GET",
    headers: { accept: attachment.mediaType },
    redirect: "error",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Remote media server returned HTTP " + response.status);
  }
  const returnedType = normalizedMime(response.headers.get("content-type"));
  if (returnedType !== attachment.mediaType) {
    await response.body?.cancel();
    throw new TypeError("Remote media Content-Type does not match the ActivityPub attachment");
  }
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader !== null) {
    const length = Number(lengthHeader);
    if (!Number.isSafeInteger(length) || length < 1 || length > maxBytes) {
      await response.body?.cancel();
      throw new RangeError("Remote image exceeds the Blogger upload limit");
    }
  }
  if (!response.body) throw new TypeError("Remote media response has no body");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Remote media exceeded the Blogger upload limit");
        throw new RangeError("Remote image exceeds the Blogger upload limit");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total < 1) throw new TypeError("Remote image is empty");
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  if (!bloggerImageSignatureMatches(attachment.mediaType, bytes.subarray(0, 64))) {
    throw new TypeError("Remote image bytes do not match the declared MIME type");
  }
  return bytes;
}

export async function federatedMediaFingerprint(
  ownerId: string,
  objectId: string,
  attachment: NormalizedFederatedAttachment
): Promise<string> {
  const canonical = JSON.stringify([
    ownerId, objectId, attachment.url, attachment.mediaType, attachment.name
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
