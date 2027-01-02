export type D1JournalEnv = {
  D1_JOURNAL_ENABLED?: string;
  D1_JOURNAL_URL?: string;
  D1_JOURNAL_ACCESS_CLIENT_ID?: string;
  D1_JOURNAL_ACCESS_CLIENT_SECRET?: string;
  D1_JOURNAL_HMAC_KEY?: string;
  BLUESKI_ACTIONS_WEBHOOK_TOKEN?: string;
};

export type D1JournalBlog = { id: string; name: string; url: string; role: "ADMIN" | "AUTHOR" };

export type D1JournalCommand = {
  command_id: string;
  operation: "reaction.set.v1" | "blogger.blogs.reconcile.v1" | "blogger.blog.sync.v1";
  actor_id: string;
  google_sub?: string;
  encrypted_refresh_token?: string;
  blog_id?: string;
  post_key: string;
  liked: boolean;
  blogs?: D1JournalBlog[];
  created_at: number;
  expires_at: number;
};

export type D1JournalLeasedCommand = D1JournalCommand & {
  payload_sha256: string;
  sequence: number;
  status: "leased";
  lease_id: string;
  lease_until: number;
  attempts: number;
};

const JOURNAL_HOST = "ingest.blueski.top";

const WAKE_REPOSITORY = "Trendyzima/Testagram-backend-";
const WAKE_EVENT = "blueski-vps-wake";
const wakeDispatches = new Map<string, { until: number; promise: Promise<void> }>();

export async function dispatchVpsWakeSignal(
  env: D1JournalEnv,
  resource: "d1.rows_read" | "d1.rows_written"
): Promise<void> {
  const token = env.BLUESKI_ACTIONS_WEBHOOK_TOKEN?.trim() || "";
  if (token.length < 20) throw new Error("vps_wake_dispatch_not_configured");
  const now = Date.now();
  const existing = wakeDispatches.get(resource);
  if (existing && existing.until > now) return existing.promise;
  const task = (async () => {
    const requestedAt = new Date().toISOString();
    const epoch = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      event_type: WAKE_EVENT,
      client_payload: {
        request_id: "wake_" + String(epoch),
        requested_at: requestedAt,
        resource,
        source: "blueski-main-worker"
      }
    });
    const response = await fetch("https://api.github.com/repos/" + WAKE_REPOSITORY + "/dispatches", {
      method: "POST",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(5000)
    });
    if (response.status !== 204) {
      await response.body?.cancel().catch(() => {});
      throw new Error("vps_wake_dispatch_failed_http_" + response.status);
    }
  })();
  wakeDispatches.set(resource, { until: now + 60_000, promise: task });
  try {
    await task;
  } catch (error) {
    const current = wakeDispatches.get(resource);
    if (current?.promise === task) wakeDispatches.delete(resource);
    throw error;
  }
}

const MAX_RESPONSE_BYTES = 64 * 1024;
const COMMAND_ID = /^[A-Za-z0-9_-]{16,96}$/;
const SHA256 = /^[a-f0-9]{64}$/;

function journalEndpoint(env: D1JournalEnv, path: string): URL {
  if (env.D1_JOURNAL_ENABLED !== "true" ||
      !env.D1_JOURNAL_URL ||
      !env.D1_JOURNAL_ACCESS_CLIENT_ID ||
      !env.D1_JOURNAL_ACCESS_CLIENT_SECRET ||
      new TextEncoder().encode(env.D1_JOURNAL_HMAC_KEY || "").length < 32) {
    throw new Error("d1_journal_not_configured");
  }
  const base = new URL(env.D1_JOURNAL_URL);
  if (base.protocol !== "https:" || base.hostname !== JOURNAL_HOST ||
      base.port || base.pathname !== "/" || base.search || base.hash ||
      base.username || base.password) {
    throw new Error("d1_journal_endpoint_not_allowed");
  }
  return new URL(path, base);
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
}

async function journalAccessHeaders(
  env: D1JournalEnv, method: string, path: string, body: string
): Promise<Record<string, string>> {
  const clientId = env.D1_JOURNAL_ACCESS_CLIENT_ID || "";
  const clientSecret = env.D1_JOURNAL_ACCESS_CLIENT_SECRET || "";
  const hmacKey = env.D1_JOURNAL_HMAC_KEY || "";
  if (!clientId || !clientSecret || new TextEncoder().encode(hmacKey).length < 32) {
    throw new Error("d1_journal_access_credentials_missing");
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
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Testagram-Timestamp": timestamp,
    "X-Testagram-Nonce": nonce,
    "X-Testagram-Signature": signature,
    "CF-Access-Client-Id": clientId,
    "CF-Access-Client-Secret": clientSecret
  };
}

async function readBounded(response: Response, limit = MAX_RESPONSE_BYTES): Promise<string> {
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
      throw new Error("d1_journal_response_too_large");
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

async function journalPost<T>(env: D1JournalEnv, path: string, value: unknown, maxResponseBytes = MAX_RESPONSE_BYTES): Promise<T> {
  const url = journalEndpoint(env, path);
  const body = JSON.stringify(value);
  const headers = await journalAccessHeaders(env, "POST", url.pathname, body);
  const response = await fetch(url, {
    method: "POST",
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(4000)
  });
  if (response.status >= 300 && response.status < 400) throw new Error("d1_journal_redirect_rejected");
  const text = await readBounded(response, maxResponseBytes);
  if (!response.ok) {
    const code = (() => {
      try { return String((JSON.parse(text) as { error?: unknown }).error || "journal_request_failed"); }
      catch { return "journal_request_failed"; }
    })();
    throw new Error("d1_journal_" + code);
  }
  try { return JSON.parse(text) as T; }
  catch { throw new Error("d1_journal_response_invalid"); }
}

export function isD1JournalConfigured(env: D1JournalEnv): boolean {
  try {
    journalEndpoint(env, "/v1/journal/commands");
    return true;
  } catch {
    return false;
  }
}

function validJournalBlog(blog: D1JournalBlog): boolean {
  if (!blog || typeof blog !== "object" || Array.isArray(blog)) return false;
  if (Object.keys(blog).some(key => !["id", "name", "url", "role"].includes(key))) return false;
  if (typeof blog.url !== "string" || blog.url.length > 2048 || /[\r\n\u0000]/.test(blog.url)) return false;
  let parsed: URL;
  try { parsed = new URL(blog.url); } catch { return false; }
  return typeof blog.id === "string" && /^[0-9]{5,30}$/.test(blog.id) &&
    typeof blog.name === "string" && blog.name.length <= 200 && !/[\r\n\u0000]/.test(blog.name) &&
    (parsed.protocol === "https:" || parsed.protocol === "http:") && !!parsed.hostname &&
    !parsed.username && !parsed.password && !parsed.port &&
    (blog.role === "ADMIN" || blog.role === "AUTHOR");
}

function validJournalCommandPayload(command: D1JournalCommand): boolean {
  const allowed = new Set([
    "command_id", "operation", "actor_id", "google_sub", "encrypted_refresh_token", "blog_id",
    "post_key", "liked", "blogs", "created_at", "expires_at"
  ]);
  if (!command || typeof command !== "object" || Array.isArray(command) ||
      Object.keys(command).some(key => !allowed.has(key)) ||
      !COMMAND_ID.test(command.command_id) ||
      !["reaction.set.v1", "blogger.blogs.reconcile.v1", "blogger.blog.sync.v1"].includes(command.operation) ||
      typeof command.actor_id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(command.actor_id) ||
      typeof command.post_key !== "string" || typeof command.liked !== "boolean" ||
      !Number.isSafeInteger(command.created_at) || !Number.isSafeInteger(command.expires_at) ||
      command.expires_at <= command.created_at || command.expires_at - command.created_at > 86400) return false;
  if (command.operation === "reaction.set.v1") {
    return command.google_sub === undefined && command.encrypted_refresh_token === undefined &&
      command.blog_id === undefined && command.blogs === undefined &&
      command.post_key.length > 0 && command.post_key.length <= 2048 &&
      !/[\r\n\u0000]/.test(command.post_key);
  }
  if (command.operation === "blogger.blog.sync.v1") {
    return typeof command.google_sub === "string" && command.google_sub.length > 0 &&
      command.google_sub.length <= 255 && !/[\r\n\u0000]/.test(command.google_sub) &&
      command.encrypted_refresh_token === undefined && command.blog_id !== undefined &&
      /^[0-9]{5,30}$/.test(command.blog_id) && command.post_key === "" &&
      command.liked === false && command.blogs === undefined;
  }
  if (typeof command.google_sub !== "string" || command.google_sub.length < 1 ||
      command.google_sub.length > 255 || /[\r\n\u0000]/.test(command.google_sub) ||
      command.blog_id !== undefined || command.post_key !== "" || command.liked !== false) return false;
  if (command.encrypted_refresh_token !== undefined) {
    return typeof command.encrypted_refresh_token === "string" &&
      /^[A-Za-z0-9_-]{40,8192}$/.test(command.encrypted_refresh_token) &&
      command.blogs === undefined;
  }
  return Array.isArray(command.blogs) && command.blogs.length >= 1 &&
    command.blogs.length <= 100 && command.blogs.every(validJournalBlog) &&
    new Set(command.blogs.map(blog => blog.id)).size === command.blogs.length;
}

export async function submitD1JournalCommand(
  env: D1JournalEnv,
  command: D1JournalCommand
): Promise<{ command_id: string; status: string; duplicate: boolean }> {
  if (!validJournalCommandPayload(command)) {
    throw new Error("d1_journal_command_invalid");
  }
  if (new TextEncoder().encode(JSON.stringify(command)).length > 60 * 1024) {
    throw new Error("d1_journal_command_too_large");
  }
  const result = await journalPost<{ command_id: string; status: string; duplicate: boolean }>(
    env, "/v1/journal/commands", command
  );
  if (result.command_id !== command.command_id ||
      !["pending", "leased", "applied", "rejected"].includes(result.status)) {
    throw new Error("d1_journal_submit_response_invalid");
  }
  return result;
}

export async function putPublicFeedSnapshot(
  env: D1JournalEnv,
  key: string,
  payload: unknown,
  nowMs = Date.now()
): Promise<void> {
  if (!/^public-posts:v1:(?:[1-9][0-9]{0,2}):(?:[1-9][0-9]{0,5})$/.test(key)) {
    throw new Error("public_feed_snapshot_key_invalid");
  }
  const body = JSON.stringify(payload);
  if (new TextEncoder().encode(body).length > 256 * 1024) {
    throw new Error("public_feed_snapshot_too_large");
  }
  const createdAt = Math.floor(nowMs / 1000);
  const result = await journalPost<{ stored: boolean; key: string; scope: string }>(
    env,
    "/v1/continuity/public-snapshots/put",
    { scope: "public-posts", key, created_at: createdAt, expires_at: createdAt + 300, payload }
  );
  if (result.stored !== true || result.key !== key || result.scope !== "public-posts") {
    throw new Error("public_feed_snapshot_store_response_invalid");
  }
}

export async function getPublicFeedSnapshot(
  env: D1JournalEnv,
  key: string,
  nowMs = Date.now()
): Promise<unknown | null> {
  if (!/^public-posts:v1:(?:[1-9][0-9]{0,2}):(?:[1-9][0-9]{0,5})$/.test(key)) {
    throw new Error("public_feed_snapshot_key_invalid");
  }
  let result: {
    scope: string; key: string; created_at: number; expires_at: number; payload: unknown
  };
  try {
    result = await journalPost<{
      scope: string; key: string; created_at: number; expires_at: number; payload: unknown
    }>(env, "/v1/continuity/public-snapshots/get", { scope: "public-posts", key }, 300 * 1024);
  } catch (error) {
    if (error instanceof Error && error.message === "d1_journal_public_snapshot_not_found") return null;
    throw error;
  }
  const now = Math.floor(nowMs / 1000);
  if (result.scope !== "public-posts" || result.key !== key ||
      !Number.isSafeInteger(result.created_at) || !Number.isSafeInteger(result.expires_at) ||
      result.created_at > now + 60 || result.expires_at <= now ||
      result.expires_at - result.created_at > 300 ||
      !result.payload || typeof result.payload !== "object" || Array.isArray(result.payload)) {
    throw new Error("public_feed_snapshot_response_invalid");
  }
  return result.payload;
}

export async function reportD1QuotaFailure(
  env: D1JournalEnv,
  resource: "d1.rows_read" | "d1.rows_written"
): Promise<void> {
  const result = await journalPost<{ resource: string; state: string; accepted: boolean }>(
    env,
    "/v1/continuity/quota-signal",
    { resource, window: "daily", observed_at: Math.floor(Date.now() / 1000) }
  );
  if (result.resource !== resource || result.state !== "takeover" || result.accepted !== true) {
    throw new Error("d1_quota_signal_response_invalid");
  }
}

export async function leaseD1JournalCommands(
  env: D1JournalEnv,
  limit = 10
): Promise<{ lease_id: string; commands: D1JournalLeasedCommand[] }> {
  const leaseId = crypto.randomUUID();
  const result = await journalPost<{ lease_id: string; commands: D1JournalLeasedCommand[] }>(
    env, "/v1/journal/lease", { lease_id: leaseId, limit }
  );
  if (!Number.isInteger(limit) || limit < 1 || limit > 20 ||
      result.lease_id !== leaseId || !Array.isArray(result.commands) || result.commands.length > limit) {
    throw new Error("d1_journal_lease_response_invalid");
  }
  let previousSequence = 0;
  const commandIds = new Set<string>();
  const allowedLeaseKeys = new Set([
    "command_id", "operation", "actor_id", "google_sub", "encrypted_refresh_token", "blog_id",
    "post_key", "liked", "blogs", "created_at", "expires_at", "payload_sha256", "sequence",
    "status", "lease_id", "lease_until", "attempts"
  ]);
  for (const command of result.commands) {
    const payload: D1JournalCommand = {
      command_id: command.command_id,
      operation: command.operation,
      actor_id: command.actor_id,
      ...(command.google_sub !== undefined ? { google_sub: command.google_sub } : {}),
      ...(command.encrypted_refresh_token !== undefined ? { encrypted_refresh_token: command.encrypted_refresh_token } : {}),
      ...(command.blog_id !== undefined ? { blog_id: command.blog_id } : {}),
      post_key: command.post_key,
      liked: command.liked,
      ...(command.blogs !== undefined ? { blogs: command.blogs } : {}),
      created_at: command.created_at,
      expires_at: command.expires_at
    };
    if (Object.keys(command).some(key => !allowedLeaseKeys.has(key)) ||
        !validJournalCommandPayload(payload) ||
        command.status !== "leased" ||
        command.lease_id !== leaseId ||
        !SHA256.test(command.payload_sha256) ||
        !Number.isSafeInteger(command.sequence) || command.sequence <= previousSequence ||
        !Number.isSafeInteger(command.lease_until) ||
        !Number.isSafeInteger(command.attempts) || command.attempts < 1 ||
        commandIds.has(command.command_id)) {
      throw new Error("d1_journal_leased_command_invalid");
    }
    previousSequence = command.sequence;
    commandIds.add(command.command_id);
  }
  return result;
}

export async function acknowledgeD1JournalCommand(
  env: D1JournalEnv,
  commandId: string,
  leaseId: string,
  status: "applied" | "rejected",
  reason = ""
): Promise<void> {
  if (!COMMAND_ID.test(commandId) || !COMMAND_ID.test(leaseId) || reason.length > 128) {
    throw new Error("d1_journal_ack_invalid");
  }
  await journalPost<{ status: string }>(env, "/v1/journal/ack", {
    command_id: commandId, lease_id: leaseId, status, reason
  });
}

export async function verifyD1JournalPayloadDigest(command: D1JournalLeasedCommand): Promise<boolean> {
  const canonical = JSON.stringify({
    command_id: command.command_id,
    operation: command.operation,
    actor_id: command.actor_id,
    ...(command.google_sub !== undefined ? { google_sub: command.google_sub } : {}),
    ...(command.encrypted_refresh_token !== undefined ? { encrypted_refresh_token: command.encrypted_refresh_token } : {}),
    ...(command.blog_id !== undefined ? { blog_id: command.blog_id } : {}),
    post_key: command.post_key,
    liked: command.liked,
    ...(command.blogs ? { blogs: command.blogs } : {}),
    created_at: command.created_at,
    expires_at: command.expires_at
  });
  const digest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
  return digest === command.payload_sha256;
}