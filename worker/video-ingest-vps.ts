export type VpsVideoCandidate = {
  post_id: string;
  post_url: string;
  title: string;
  author: string;
  published?: string;
  updated?: string;
  has_video: true;
  content_hash: string;
};

export type VpsVideoManifest = {
  job_id: string;
  blog_id: string;
  created_at: string;
  expires_at: string;
  etag?: string;
  last_modified?: string;
  candidates: VpsVideoCandidate[];
};

export type VpsVideoIngestEnv = {
  VIDEO_INGEST_URL?: string;
  VIDEO_INGEST_ACCESS_CLIENT_ID?: string;
  VIDEO_INGEST_ACCESS_CLIENT_SECRET?: string;
  VIDEO_INGEST_HMAC_KEY?: string;
  BLOGGER_PUBLISH_RELAY_ENABLED?: string;
  BLOGGER_PUBLISH_VPS_URL?: string;
  BLOGGER_PUBLISH_ACCESS_CLIENT_ID?: string;
  BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET?: string;
  BLOGGER_PUBLISH_HMAC_KEY?: string;
};

const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_CANDIDATES = 20;
const MAX_TTL_MS = 4 * 60 * 60 * 1000;
const JOB_ID = /^[A-Za-z0-9_-]{16,96}$/;
const BLOG_ID = /^[0-9]{5,30}$/;
const POST_ID = /^[0-9]{5,30}$/;
const SHA256 = /^[a-f0-9]{64}$/i;

function endpoint(env: VpsVideoIngestEnv, path: string): URL {
  if (!env.VIDEO_INGEST_URL || !env.VIDEO_INGEST_ACCESS_CLIENT_ID || !env.VIDEO_INGEST_ACCESS_CLIENT_SECRET ||
      new TextEncoder().encode(env.VIDEO_INGEST_HMAC_KEY || "").length < 32) {
    throw new Error("vps_ingest_not_configured");
  }
  const base = new URL(env.VIDEO_INGEST_URL);
  if (base.protocol !== "https:" || base.hostname !== "ingest.blueski.top" ||
      base.port || base.pathname !== "/" || base.search || base.hash ||
      base.username || base.password) {
    throw new Error("vps_ingest_endpoint_not_allowed");
  }
  return new URL(path, base);
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

async function accessHeaders(
  env: VpsVideoIngestEnv, method: string, path: string, body = ""
): Promise<Record<string, string>> {
  const clientId = env.VIDEO_INGEST_ACCESS_CLIENT_ID || "";
  const clientSecret = env.VIDEO_INGEST_ACCESS_CLIENT_SECRET || "";
  const hmacKey = env.VIDEO_INGEST_HMAC_KEY || "";
  if (!clientId || !clientSecret || new TextEncoder().encode(hmacKey).length < 32) {
    throw new Error("vps_ingest_access_credentials_missing");
  }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const bodyDigest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const canonical = [method.toUpperCase(), path, timestamp, nonce, bodyDigest].join("\n");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(hmacKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  return {
    "X-Testagram-Timestamp": timestamp,
    "X-Testagram-Nonce": nonce,
    "X-Testagram-Signature": signature,
    "CF-Access-Client-Id": clientId,
    "CF-Access-Client-Secret": clientSecret
  };
}

async function boundedText(response: Response, limit: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    total += part.value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new Error("vps_ingest_manifest_too_large");
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
}

export function validateVpsVideoManifest(
  value: unknown,
  expectedJobId: string,
  expectedBlogId: string,
  nowMs = Date.now()
): VpsVideoManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("vps_ingest_manifest_invalid");
  const row = value as Record<string, unknown>;
  if (row.job_id !== expectedJobId || row.blog_id !== expectedBlogId ||
      typeof row.created_at !== "string" || typeof row.expires_at !== "string" ||
      !Array.isArray(row.candidates) || row.candidates.length > MAX_CANDIDATES) {
    throw new Error("vps_ingest_manifest_identity_invalid");
  }
  const created = Date.parse(row.created_at);
  const expires = Date.parse(row.expires_at);
  if (!Number.isFinite(created) || !Number.isFinite(expires) ||
      created > nowMs + 60_000 || expires <= nowMs || expires - created > MAX_TTL_MS + 60_000) {
    throw new Error("vps_ingest_manifest_ttl_invalid");
  }
  const etag = row.etag === undefined ? undefined : row.etag;
  const lastModified = row.last_modified === undefined ? undefined : row.last_modified;
  if ((etag !== undefined && (typeof etag !== "string" || etag.length > 256 || /[\r\n]/.test(etag))) ||
      (lastModified !== undefined && (typeof lastModified !== "string" || lastModified.length > 128 || /[\r\n]/.test(lastModified) || !Number.isFinite(Date.parse(lastModified))))) {
    throw new Error("vps_ingest_validator_invalid");
  }
  const candidates: VpsVideoCandidate[] = [];
  for (const item of row.candidates) {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("vps_ingest_candidate_invalid");
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.post_id !== "string" || !POST_ID.test(candidate.post_id) ||
        typeof candidate.post_url !== "string" || candidate.post_url.length > 2048 ||
        typeof candidate.title !== "string" || candidate.title.length > 300 ||
        typeof candidate.author !== "string" || candidate.author.length > 160 ||
        candidate.has_video !== true || typeof candidate.content_hash !== "string" || !SHA256.test(candidate.content_hash)) {
      throw new Error("vps_ingest_candidate_invalid");
    }
    const postUrl = new URL(candidate.post_url);
    if (postUrl.protocol !== "https:" || !postUrl.hostname || postUrl.username || postUrl.password) {
      throw new Error("vps_ingest_candidate_url_invalid");
    }
    for (const field of ["published", "updated"] as const) {
      const fieldValue = candidate[field];
      if (fieldValue !== undefined && (typeof fieldValue !== "string" || fieldValue.length > 64 || (fieldValue !== "" && !Number.isFinite(Date.parse(fieldValue))))) {
        throw new Error("vps_ingest_candidate_date_invalid");
      }
    }
    candidates.push({
      post_id: candidate.post_id,
      post_url: candidate.post_url,
      title: candidate.title,
      author: candidate.author,
      published: typeof candidate.published === "string" && candidate.published ? candidate.published : undefined,
      updated: typeof candidate.updated === "string" && candidate.updated ? candidate.updated : undefined,
      has_video: true,
      content_hash: candidate.content_hash.toLowerCase()
    });
  }
  return {
    job_id: expectedJobId,
    blog_id: expectedBlogId,
    created_at: row.created_at,
    expires_at: row.expires_at,
    etag: typeof etag === "string" ? etag : undefined,
    last_modified: typeof lastModified === "string" && lastModified ? lastModified : undefined,
    candidates
  };
}

export async function assertVpsVideoIngestReady(env: VpsVideoIngestEnv): Promise<void> {
  const url = endpoint(env, "/readyz");
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        "CF-Access-Client-Id": env.VIDEO_INGEST_ACCESS_CLIENT_ID!,
        "CF-Access-Client-Secret": env.VIDEO_INGEST_ACCESS_CLIENT_SECRET!
      },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(5_000)
    });
  } catch {
    // A sleeping machine or unavailable private tunnel commonly surfaces as
    // a network error/timeout. Those are wakeable; auth and contract failures
    // below are deliberately not translated into a wake request.
    throw new Error("vps_ingest_not_ready");
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    if ([502, 503, 504, 521, 522, 523, 524].includes(response.status)) {
      throw new Error("vps_ingest_not_ready");
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("vps_ingest_access_denied");
    }
    throw new Error("vps_ingest_readiness_http_" + response.status);
  }
  const raw = await boundedText(response, 4 * 1024);
  let status: unknown;
  try { status = JSON.parse(raw); }
  catch { throw new Error("vps_ingest_readiness_invalid"); }
  if (!status || typeof status !== "object" || (status as Record<string, unknown>).ready !== true ||
      (status as Record<string, unknown>).role !== "metadata-ingest") {
    throw new Error("vps_ingest_not_ready");
  }
}

export async function requestVpsVideoManifest(
  env: VpsVideoIngestEnv,
  input: { job_id: string; blog_id: string; etag?: string | null; last_modified?: string | null }
): Promise<VpsVideoManifest> {
  if (!JOB_ID.test(input.job_id) || !BLOG_ID.test(input.blog_id)) throw new Error("vps_ingest_job_identity_invalid");
  await assertVpsVideoIngestReady(env);
  const url = endpoint(env, "/v1/jobs");
  const body = JSON.stringify({
    job_id: input.job_id,
    blog_id: input.blog_id,
    ...(input.etag ? { etag: input.etag } : {}),
    ...(input.last_modified ? { last_modified: input.last_modified } : {})
  });
  const access = await bloggerPublishAccessHeaders(env, "POST", url.pathname, body);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...access,
        "CF-Access-Client-Id": env.VIDEO_INGEST_ACCESS_CLIENT_ID!,
        "CF-Access-Client-Secret": env.VIDEO_INGEST_ACCESS_CLIENT_SECRET!
      },
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(20_000)
    });
  } catch {
    throw new Error("vps_ingest_not_ready");
  }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    if ([502, 503, 504, 521, 522, 523, 524].includes(response.status)) {
      throw new Error("vps_ingest_not_ready");
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error("vps_ingest_access_denied");
    }
    throw new Error("vps_ingest_http_" + response.status);
  }
  const raw = await boundedText(response, MAX_MANIFEST_BYTES);
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error("vps_ingest_manifest_json_invalid"); }
  return validateVpsVideoManifest(parsed, input.job_id, input.blog_id);
}

export async function acknowledgeVpsVideoManifest(env: VpsVideoIngestEnv, jobId: string): Promise<void> {
  if (!JOB_ID.test(jobId)) throw new Error("vps_ingest_job_identity_invalid");
  const path = "/v1/jobs/" + jobId;
  const url = endpoint(env, path);
  const access = await accessHeaders(env, "DELETE", url.pathname, "");
  const response = await fetch(url, {
    method: "DELETE",
    headers: {
      accept: "application/json",
      ...access
    },
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000)
  });
  if (response.status !== 204) {
    await response.body?.cancel().catch(() => {});
    throw new Error("vps_ingest_ack_http_" + response.status);
  }
}

/**
 * Verify a Main-to-Instabox control-plane acknowledgment using the dedicated
 * Cloudflare Access service token and a fresh timestamp/nonce pair.
 */
function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) difference |= (a[i] || 0) ^ (b[i] || 0);
  return difference === 0;
}

/** Verify the dedicated Cloudflare Access service token and a fresh nonce-bearing request. */
export async function verifyVpsIngestAccessToken(
  env: VpsVideoIngestEnv,
  request: Request,
  body: string,
  nowMs = Date.now()
): Promise<boolean> {
  const expectedId = env.VIDEO_INGEST_ACCESS_CLIENT_ID || "";
  const expectedSecret = env.VIDEO_INGEST_ACCESS_CLIENT_SECRET || "";
  const hmacKey = env.VIDEO_INGEST_HMAC_KEY || "";
  const headers = request.headers;
  const suppliedId = headers.get("CF-Access-Client-Id") || "";
  const suppliedSecret = headers.get("CF-Access-Client-Secret") || "";
  const timestamp = headers.get("X-Testagram-Timestamp") || "";
  const nonce = headers.get("X-Testagram-Nonce") || "";
  const suppliedSignature = (headers.get("X-Testagram-Signature") || "").toLowerCase();
  if (!expectedId || !expectedSecret || new TextEncoder().encode(hmacKey).length < 32 ||
      !constantTimeEqual(expectedId, suppliedId) || !constantTimeEqual(expectedSecret, suppliedSecret) ||
      !/^[0-9]{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce) ||
      !/^[a-f0-9]{64}$/.test(suppliedSignature)) return false;
  const timestampMs = Number(timestamp) * 1000;
  if (!Number.isSafeInteger(timestampMs) || Math.abs(nowMs - timestampMs) > 300_000) return false;
  const path = new URL(request.url).pathname;
  const bodyDigest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const canonical = [request.method.toUpperCase(), path, timestamp, nonce, bodyDigest].join("\n");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(hmacKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const expectedSignature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  return constantTimeEqual(expectedSignature, suppliedSignature);
}


function bloggerPublishEndpoint(env: VpsVideoIngestEnv, path: string): URL {
  if (env.BLOGGER_PUBLISH_RELAY_ENABLED !== "true" || !env.BLOGGER_PUBLISH_VPS_URL ||
      !env.BLOGGER_PUBLISH_ACCESS_CLIENT_ID ||
      !env.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET ||
      new TextEncoder().encode(env.BLOGGER_PUBLISH_HMAC_KEY || "").length < 32) {
    throw new Error("vps_publish_not_configured");
  }
  const base = new URL(env.BLOGGER_PUBLISH_VPS_URL);
  if (base.protocol !== "https:" || base.hostname !== "ingest.blueski.top" ||
      base.port || base.pathname !== "/" || base.search || base.hash ||
      base.username || base.password) {
    throw new Error("vps_publish_endpoint_not_allowed");
  }
  return new URL(path, base);
}

async function bloggerPublishAccessHeaders(
  env: VpsVideoIngestEnv, method: string, path: string, body = ""
): Promise<Record<string, string>> {
  const clientId = env.BLOGGER_PUBLISH_ACCESS_CLIENT_ID || "";
  const clientSecret = env.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET || "";
  const hmacKey = env.BLOGGER_PUBLISH_HMAC_KEY || "";
  if (!clientId || !clientSecret || new TextEncoder().encode(hmacKey).length < 32) {
    throw new Error("vps_publish_credentials_missing");
  }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const bodyDigest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const canonical = [method.toUpperCase(), path, timestamp, nonce, bodyDigest].join("\n");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(hmacKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  return {
    "X-Testagram-Timestamp": timestamp,
    "X-Testagram-Nonce": nonce,
    "X-Testagram-Signature": signature,
    "CF-Access-Client-Id": clientId,
    "CF-Access-Client-Secret": clientSecret
  };
}

export type VpsBloggerPublishInput = {
  access_token: string;
  blog_id: string;
  idempotency_key: string;
  title: string;
  content: string;
  labels: string[];
  draft: boolean;
  custom_metadata: string;
  source_post_id?: string;
};

export type VpsBloggerPublishResult = {
  id: string;
  url?: string;
  title: string;
  draft: boolean;
  published: boolean;
  publishStatus: "succeeded" | "failed" | "unknown";
  duplicate?: boolean;
};

/**
 * Route 1: Main authenticates the member, verifies the member-owned blog and
 * obtains a short-lived Blogger access token. The VPS receives that token and
 * the exact post only in this signed HTTPS request, forwards the operation to
 * Blogger, and never writes the token or post body to its temporary spool.
 */
export async function publishBloggerViaVps(
  env: VpsVideoIngestEnv,
  input: VpsBloggerPublishInput
): Promise<Response> {
  if (!BLOG_ID.test(input.blog_id) || !/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotency_key) ||
      !input.access_token || input.access_token.length > 4096 ||
      !input.title.trim() || input.title.length > 300 ||
      !input.content.trim() || input.content.length > 100_000 ||
      !Array.isArray(input.labels) || input.labels.length > 20 ||
      (input.source_post_id !== undefined && !POST_ID.test(input.source_post_id)) ||
      typeof input.draft !== "boolean" || input.custom_metadata.length > 32 * 1024) {
    throw new Error("vps_publish_input_invalid");
  }
  const url = bloggerPublishEndpoint(env, "/v1/publish");
  const body = JSON.stringify(input);
  if (new TextEncoder().encode(body).byteLength > 128 * 1024) {
    throw new Error("vps_publish_payload_too_large");
  }
  const access = await accessHeaders(env, "POST", url.pathname, body);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...access
      },
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000)
    });
  } catch {
    // The request may have reached the VPS/Blogger before the connection was
    // lost. The caller must retain the operation key and reconcile; never
    // automatically switch routes after an ambiguous result.
    throw new Error("vps_publish_outcome_unknown");
  }
  let raw: string;
  try { raw = await boundedText(response, 32 * 1024); }
  catch { throw new Error("vps_publish_outcome_unknown"); }
  if (response.status === 429) {
    return new Response(raw || JSON.stringify({ publishStatus: "failed", failureStage: "provider" }), {
      status: 429, headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
  }
  if (response.status >= 500) {
    return new Response(raw || JSON.stringify({ publishStatus: "unknown" }), {
      status: response.status, headers: { "content-type": "application/json", "cache-control": "no-store" }
    });
  }
  return new Response(raw, {
    status: response.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
