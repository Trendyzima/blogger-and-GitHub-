import { isBloggerMediaUrl } from "./federation-media.ts";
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
  width?: number;
  height?: number;
  blurhash?: string;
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
 * must additionally use redirect: "manual"; never follow a remote redirect.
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
  const rawUrl = Array.isArray(item.url)
    ? item.url.find(entry => typeof entry === "string" || (entry && typeof entry === "object" && typeof (entry as Record<string, unknown>).href === "string"))
    : item.url;
  const linkMeta = rawUrl && typeof rawUrl === "object" && !Array.isArray(rawUrl)
    ? rawUrl as Record<string, unknown>
    : {};
  const urlValue = typeof rawUrl === "string"
    ? rawUrl
    : rawUrl && typeof rawUrl === "object" && !Array.isArray(rawUrl)
      ? String(linkMeta.href || "")
      : "";
  const mediaType = normalizedMime(item.mediaType);
  if (!mediaType) throw new TypeError("Fediverse attachment is missing its media type");
  if ((item.type === "Image" && !mediaType.startsWith("image/")) ||
      (item.type === "Video" && !mediaType.startsWith("video/")) ||
      (item.type === "Audio" && !mediaType.startsWith("audio/"))) {
    throw new TypeError("ActivityPub attachment type does not match its declared media type");
  }
  const url = validateFederatedMediaUrl(urlValue);
  const name = typeof item.name === "string" ? item.name.trim().slice(0, 300) : "";
  const meta = item.meta && typeof item.meta === "object" && !Array.isArray(item.meta)
    ? item.meta as Record<string, unknown>
    : {};
  const original = meta.original && typeof meta.original === "object" && !Array.isArray(meta.original)
    ? meta.original as Record<string, unknown>
    : {};
  const dimension = (candidate: unknown): number | undefined =>
    Number.isSafeInteger(candidate) && Number(candidate) > 0 && Number(candidate) <= 32768
      ? Number(candidate) : undefined;
  const width = dimension(item.width ?? linkMeta.width ?? original.width);
  const height = dimension(item.height ?? linkMeta.height ?? original.height);
  const blurhash = typeof item.blurhash === "string" && item.blurhash.length <= 256
    ? item.blurhash : undefined;
  return {
    type: item.type as FederatedAttachmentType,
    mediaType,
    url,
    name,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(blurhash ? { blurhash } : {})
  };
}

/** Match stored ActivityPub attachment metadata by normalized URL and MIME type.
 * Some servers serialize url as an array of Link objects; raw JSON equality
 * would silently strand valid imports when the worker later re-reads the post.
 */
export function findMatchingFederatedAttachment(
  attachments: unknown[],
  sourceUrl: string,
  sourceMediaType: string
): unknown | null {
  for (const item of attachments) {
    try {
      const normalized = normalizeFederatedAttachment(item);
      if (normalized.url === sourceUrl && normalized.mediaType === normalizedMime(sourceMediaType)) {
        return item;
      }
    } catch {
      // Ignore malformed or unsupported attachments; never fetch them.
    }
  }
  return null;
}

/**
 * Default frontend representation for a remote ActivityPub attachment.
 * This is metadata only: no media bytes are fetched, copied, cached or uploaded.
 * A member may separately request a Blogger copy through the explicit,
 * rights-confirmed import endpoint; that opt-in never changes the source URL.
 */
export function federatedMediaReference(attachment: NormalizedFederatedAttachment) {
  return {
    type: attachment.type,
    mediaType: attachment.mediaType,
    url: attachment.url,
    name: attachment.name,
    ...(attachment.width ? { width: attachment.width } : {}),
    ...(attachment.height ? { height: attachment.height } : {}),
    ...(attachment.blurhash ? { blurhash: attachment.blurhash } : {}),
    storage: "remote-reference" as const,
    storagePolicy: "remote-origin" as const,
    importRequired: false,
    canImportOnRequest: true
  };
}

export function classifyFederatedMedia(attachment: NormalizedFederatedAttachment): FederatedMediaClass {
  if (attachment.mediaType.startsWith("image/")) return "image";
  if (attachment.mediaType.startsWith("video/")) return "video";
  if (attachment.mediaType.startsWith("audio/")) return "audio";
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
  if (mediaClass === "audio" && AUDIO_TYPES.has(attachment.mediaType)) {
    return { mediaClass, destination: "google_hosted_pending", status: "awaiting_external_host", reason: "Blogger has no native audio upload; an approved Google-hosted audio provider is required." };
  }
  if (mediaClass === "document" && DOCUMENT_TYPES.has(attachment.mediaType)) {
    return { mediaClass, destination: "google_hosted_pending", status: "awaiting_external_host", reason: "An approved Google-hosted document provider is required before this file can be embedded in Blogger." };
  }
  if (mediaClass === "image" && !BLOGGER_MAIL2BLOGGER_IMAGE_TYPES.has(attachment.mediaType)) {
    return { mediaClass, destination: "google_hosted_pending", status: "awaiting_external_host", reason: "This image format needs a verified conversion path before Blogger ingestion." };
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
    redirect: "manual",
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


export interface FederatedMediaJobEnvironment {
  DB: D1Database;
}

export interface FederatedMediaImageDelivery {
  uploadJobId: string;
}

function mediaJobId(): string {
  return "fmi_" + Array.from(crypto.getRandomValues(new Uint8Array(16)),
    value => value.toString(16).padStart(2, "0")).join("");
}

/** Enqueue all attachments for one explicitly imported public object. */
export async function enqueueFederatedMediaImportJobs(
  env: FederatedMediaJobEnvironment,
  input: {
    ownerId: string;
    blogId: string;
    objectId: string;
    actorUrl: string;
    attachments: unknown[];
    visibility: "public";
    rightsConfirmed: boolean;
    rightsBasis?: string;
  }
): Promise<Array<{ id: string; mediaType: string; status: string; destination: string }>> {
  if (!input.rightsConfirmed) throw new TypeError("Redistribution rights confirmation is required");
  if (input.visibility !== "public") throw new TypeError("Only public Fediverse media may be imported to Blogger");
  const results: Array<{ id: string; mediaType: string; status: string; destination: string }> = [];
  for (const raw of input.attachments.slice(0, 20)) {
    let attachment: NormalizedFederatedAttachment;
    try { attachment = normalizeFederatedAttachment(raw); }
    catch { continue; }
    const plan = planFederatedMediaImport(attachment, {
      visibility: input.visibility,
      rightsConfirmed: input.rightsConfirmed
    });
    if (plan.status === "blocked" || plan.status === "unsupported") continue;
    const fingerprint = await federatedMediaFingerprint(input.ownerId, input.objectId, attachment);
    const initialStatus = plan.status === "ready_for_blogger_upload"
      ? "queued"
      : plan.status === "awaiting_native_editor"
        ? "awaiting_native_editor"
        : "awaiting_external_host";
    const jobId = mediaJobId();
    await env.DB.prepare(`INSERT OR IGNORE INTO federated_media_import_jobs(
      id,owner_id,blog_id,object_id,actor_url,source_media_url,source_media_type,
      source_media_name,media_class,destination_provider,status,visibility_snapshot,
      rights_confirmed_at,rights_basis,fingerprint
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,'public',CURRENT_TIMESTAMP,?,?)`)
      .bind(jobId,input.ownerId,input.blogId,input.objectId,input.actorUrl,attachment.url,
        attachment.mediaType,attachment.name,plan.mediaClass,plan.destination,initialStatus,
        String(input.rightsBasis || "member-confirmed").slice(0,120),fingerprint).run();
    const stored = await env.DB.prepare(`SELECT id,status,destination_provider,source_media_type
      FROM federated_media_import_jobs WHERE owner_id=? AND blog_id=? AND object_id=? AND fingerprint=?`)
      .bind(input.ownerId,input.blogId,input.objectId,fingerprint)
      .first<{id:string;status:string;destination_provider:string;source_media_type:string}>();
    if (stored) results.push({
      id: stored.id,
      mediaType: stored.source_media_type,
      status: stored.status,
      destination: stored.destination_provider
    });
  }
  return results;
}

export async function dispatchFederatedMediaImportJobs(
  env: FederatedMediaJobEnvironment,
  deliverImage: (job: any, attachment: NormalizedFederatedAttachment, bytes: Uint8Array) => Promise<FederatedMediaImageDelivery>,
  options: { limit?: number; now?: number } = {}
): Promise<{ claimed: number; submitted: number; blocked: number; failed: number }> {
  const limit = Math.max(1, Math.min(3, Math.floor(options.limit || 2)));
  await env.DB.prepare(`UPDATE federated_media_import_jobs SET status='retryable_failure',
    next_attempt_at=datetime('now','+1 minute'),last_error_code='stale_import_requires_reconciliation',
    updated_at=CURRENT_TIMESTAMP
    WHERE status IN ('fetching','validated') AND updated_at<datetime('now','-15 minutes')`).run();
  const rows = await env.DB.prepare(`SELECT * FROM federated_media_import_jobs
    WHERE status IN ('queued','retryable_failure')
      AND (next_attempt_at IS NULL OR datetime(next_attempt_at)<=datetime(?))
      AND rights_confirmed_at IS NOT NULL
    ORDER BY created_at ASC LIMIT ?`)
    .bind(new Date(options.now ?? Date.now()).toISOString(),limit).all<any>();
  const stats = { claimed: 0, submitted: 0, blocked: 0, failed: 0 };
  for (const job of rows.results || []) {
    const claim = await env.DB.prepare(`UPDATE federated_media_import_jobs
      SET status='fetching',attempts=attempts+1,updated_at=CURRENT_TIMESTAMP
      WHERE id=? AND status IN ('queued','retryable_failure')`).bind(job.id).run();
    if (Number(claim.meta?.changes || 0) !== 1) continue;
    stats.claimed++;
    try {
      const source = await env.DB.prepare(`SELECT o.attachments_json,o.visibility,o.deleted,a.disabled
        FROM federation_objects o JOIN federation_remote_actors a ON a.actor_url=o.actor_url
        WHERE o.object_id=? AND o.actor_url=?`).bind(job.object_id,job.actor_url).first<any>();
      const hidden = await env.DB.prepare("SELECT 1 FROM federation_moderation WHERE object_id=? AND action='hidden' LIMIT 1")
        .bind(job.object_id).first();
      const blocked = await env.DB.prepare("SELECT 1 FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=? LIMIT 1")
        .bind(job.owner_id,job.actor_url).first();
      if (!source || source.visibility !== "public" || Number(source.deleted) !== 0 ||
          Number(source.disabled) !== 0 || hidden || blocked || !job.rights_confirmed_at) {
        await env.DB.prepare("UPDATE federated_media_import_jobs SET status='blocked',last_error_code='source_no_longer_eligible',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='fetching'")
          .bind(job.id).run();
        stats.blocked++;
        continue;
      }
      let attachments: unknown[] = [];
      try { attachments = JSON.parse(String(source.attachments_json || "[]")); } catch { attachments = []; }
      const raw = findMatchingFederatedAttachment(
        attachments, String(job.source_media_url || ""), String(job.source_media_type || "")
      );
      if (!raw) {
        await env.DB.prepare("UPDATE federated_media_import_jobs SET status='blocked',last_error_code='source_attachment_removed',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='fetching'")
          .bind(job.id).run();
        stats.blocked++;
        continue;
      }
      const attachment = normalizeFederatedAttachment(raw);
      const plan = planFederatedMediaImport(attachment, {
        visibility: "public", rightsConfirmed: true
      });
      const existingCopy=await env.DB.prepare(`SELECT provider_asset_id,provider_media_url FROM federated_media_import_jobs
        WHERE owner_id=? AND blog_id=? AND source_media_url=? AND source_media_type=?
          AND status='verified' AND provider_media_url IS NOT NULL LIMIT 1`)
        .bind(job.owner_id,job.blog_id,job.source_media_url,job.source_media_type).first<any>();
      if(existingCopy&&typeof existingCopy.provider_media_url==="string"&&isBloggerMediaUrl(existingCopy.provider_media_url)){
        await env.DB.prepare(`UPDATE federated_media_import_jobs SET status='verified',
          provider_asset_id=?,provider_media_url=?,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP
          WHERE id=? AND status='fetching'`)
          .bind(existingCopy.provider_asset_id,existingCopy.provider_media_url,job.id).run();
        stats.submitted++;
        continue;
      }
      if (plan.destination !== "blogger_mail2blogger" || plan.status !== "ready_for_blogger_upload") {
        await env.DB.prepare("UPDATE federated_media_import_jobs SET status='permanent_failure',last_error_code='no_automated_blogger_provider_for_media_type',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='fetching'")
          .bind(job.id).run();
        stats.failed++;
        continue;
      }
      const bytes = await fetchBloggerImportImage(attachment);
      await env.DB.prepare("UPDATE federated_media_import_jobs SET status='validated',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='fetching'")
        .bind(job.id).run();
      const delivery = await deliverImage(job,attachment,bytes);
      await env.DB.prepare(`UPDATE federated_media_import_jobs SET status='uploading',
        provider_upload_job_id=?,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status IN ('validated','upload_pending')`)
        .bind(delivery.uploadJobId,job.id).run();
      stats.submitted++;
    } catch (error) {
      const attempts = Number(job.attempts || 0) + 1;
      const permanent = attempts >= 5 || error instanceof TypeError && /Unsafe|Invalid ActivityPub|not supported|rights/i.test(error.message);
      const delay = Math.min(21600,30 * Math.pow(2,Math.min(attempts - 1,10)));
      await env.DB.prepare(`UPDATE federated_media_import_jobs SET status=?,
        next_attempt_at=?,last_error_code=?,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status IN ('fetching','validated')`)
        .bind(permanent ? "permanent_failure" : "retryable_failure",
          new Date((options.now ?? Date.now()) + delay * 1000).toISOString(),
          error instanceof RangeError ? "remote_media_too_large" : error instanceof TypeError ? "remote_media_invalid" : "remote_media_fetch_or_delivery_failed",
          job.id).run();
      stats.failed++;
    }
  }
  return stats;
}

/** Reconcile Fediverse jobs only from an already verified Blogger media_upload_job. */
export async function reconcileFederatedMediaImportJobs(env: FederatedMediaJobEnvironment): Promise<number> {
  const rows = await env.DB.prepare(`SELECT f.id AS import_id,f.status AS import_status,
      u.status AS upload_status,u.media_asset_id,u.error_code,a.media_url
    FROM federated_media_import_jobs f
    JOIN media_upload_jobs u ON u.id=f.provider_upload_job_id AND u.owner_id=f.owner_id
    LEFT JOIN media_assets a ON a.id=u.media_asset_id AND a.owner_id=f.owner_id AND a.blog_id=f.blog_id
    WHERE f.status='uploading' LIMIT 50`).all<any>();
  let changed = 0;
  for (const row of rows.results || []) {
    if (row.upload_status === "verified" && row.media_asset_id && isBloggerMediaUrl(String(row.media_url||""))) {
      const result = await env.DB.prepare(`UPDATE federated_media_import_jobs SET status='verified',
        provider_asset_id=?,provider_media_url=?,last_error_code=NULL,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status='uploading'`)
        .bind(row.media_asset_id,row.media_url,row.import_id).run();
      changed += Number(result.meta?.changes || 0);
    } else if (row.upload_status === "verified") {
      const result = await env.DB.prepare(`UPDATE federated_media_import_jobs SET status='permanent_failure',
        last_error_code='provider_asset_not_verified_as_blogger_media',updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status='uploading'`).bind(row.import_id).run();
      changed += Number(result.meta?.changes || 0);
    } else if (row.upload_status === "failed") {
      const permanent = row.error_code === "mail2blogger_published_immediately" ||
        row.error_code === "mail2blogger_draft_marker_ambiguous";
      const result = await env.DB.prepare(`UPDATE federated_media_import_jobs SET status=?,
        next_attempt_at=CASE WHEN ?=1 THEN NULL ELSE datetime('now','+5 minutes') END,
        last_error_code=COALESCE(?, 'blogger_upload_failed'),
        provider_upload_job_id=NULL,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND status='uploading'`)
        .bind(permanent ? "permanent_failure" : "retryable_failure",permanent ? 1 : 0,row.error_code,row.import_id).run();
      changed += Number(result.meta?.changes || 0);
    }
  }
  return changed;
}
