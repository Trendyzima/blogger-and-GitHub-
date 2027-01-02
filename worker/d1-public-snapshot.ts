export type D1PublicSnapshotEnv = {
  D1_JOURNAL_ENABLED?: string;
  D1_JOURNAL_URL?: string;
  D1_JOURNAL_ACCESS_CLIENT_ID?: string;
  D1_JOURNAL_ACCESS_CLIENT_SECRET?: string;
  D1_JOURNAL_HMAC_KEY?: string;
};

const MAX_SNAPSHOT_BYTES = 256 * 1024;
const MAX_SNAPSHOT_TTL_MS = 5 * 60 * 1000;

function snapshotEndpoint(env: D1PublicSnapshotEnv, path: string): URL {
  if (env.D1_JOURNAL_ENABLED !== "true" || !env.D1_JOURNAL_URL ||
      !env.D1_JOURNAL_ACCESS_CLIENT_ID || !env.D1_JOURNAL_ACCESS_CLIENT_SECRET ||
      new TextEncoder().encode(env.D1_JOURNAL_HMAC_KEY || "").length < 32) {
    throw new Error("d1_continuity_not_configured");
  }
  const base = new URL(env.D1_JOURNAL_URL);
  if (base.protocol !== "https:" || base.hostname !== "ingest.blueski.top" ||
      base.port || base.pathname !== "/" || base.search || base.hash ||
      base.username || base.password) {
    throw new Error("d1_continuity_endpoint_not_allowed");
  }
  return new URL(path, base);
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

async function signedHeaders(env: D1PublicSnapshotEnv, method: string, path: string, body: string): Promise<Record<string, string>> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const bodyDigest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const canonical = [method.toUpperCase(), path, timestamp, nonce, bodyDigest].join("\n");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.D1_JOURNAL_HMAC_KEY || ""),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  return {
    "content-type": "application/json",
    "accept": "application/json",
    "X-Testagram-Timestamp": timestamp,
    "X-Testagram-Nonce": nonce,
    "X-Testagram-Signature": signature,
    "CF-Access-Client-Id": env.D1_JOURNAL_ACCESS_CLIENT_ID || "",
    "CF-Access-Client-Secret": env.D1_JOURNAL_ACCESS_CLIENT_SECRET || ""
  };
}

function snapshotKey(maxResults: number, startIndex: number): string {
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 100 ||
      !Number.isInteger(startIndex) || startIndex < 1 || startIndex > 100000) {
    throw new Error("d1_snapshot_pagination_not_supported");
  }
  return "public-posts:v1:" + maxResults + ":" + startIndex;
}

function validFeedPayload(value: unknown): value is { feed: { title: { "$t": string }; entry: unknown[]; "openSearch$totalResults": { "$t": string } } } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const feed = (value as Record<string, unknown>).feed;
  if (!feed || typeof feed !== "object" || Array.isArray(feed)) return false;
  const row = feed as Record<string, unknown>;
  const title = row.title as Record<string, unknown> | null;
  const total = row["openSearch$totalResults"] as Record<string, unknown> | null;
  return !!title && typeof title["$t"] === "string" && !!total &&
    typeof total["$t"] === "string" && Array.isArray(row.entry) && row.entry.length <= 100;
}

export async function storeVpsPublicFeedSnapshot(
  env: D1PublicSnapshotEnv,
  maxResults: number,
  startIndex: number,
  payload: unknown
): Promise<boolean> {
  try {
    const key = snapshotKey(maxResults, startIndex);
    if (!validFeedPayload(payload)) return false;
    const serialized = JSON.stringify(payload);
    if (new TextEncoder().encode(serialized).byteLength > MAX_SNAPSHOT_BYTES) return false;
    const now = Date.now();
    const path = "/v1/continuity/public-snapshots/put";
    const url = snapshotEndpoint(env, path);
    const body = JSON.stringify({
      scope: "public-posts", key, created_at: Math.floor(now / 1000),
      expires_at: Math.floor((now + MAX_SNAPSHOT_TTL_MS) / 1000), payload
    });
    if (new TextEncoder().encode(body).byteLength > MAX_SNAPSHOT_BYTES) return false;
    const headers = await signedHeaders(env, "POST", url.pathname, body);
    const response = await fetch(url, {
      method: "POST", headers, body, redirect: "manual", cache: "no-store",
      signal: AbortSignal.timeout(5000)
    });
    await response.body?.cancel().catch(() => {});
    return response.status === 202;
  } catch {
    // VPS continuity is an optional read fallback. Failure to refresh its
    // bounded snapshot must never fail a successful authoritative D1 response.
    return false;
  }
}

export async function loadVpsPublicFeedSnapshot(
  env: D1PublicSnapshotEnv,
  maxResults: number,
  startIndex: number
): Promise<unknown | null> {
  try {
    const key = snapshotKey(maxResults, startIndex);
    const path = "/v1/continuity/public-snapshots/get";
    const url = snapshotEndpoint(env, path);
    const body = JSON.stringify({ scope: "public-posts", key });
    const headers = await signedHeaders(env, "POST", url.pathname, body);
    const response = await fetch(url, {
      method: "POST", headers, body, redirect: "manual", cache: "no-store",
      signal: AbortSignal.timeout(4000)
    });
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    const raw = await response.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_SNAPSHOT_BYTES + 2048) return null;
    const record = JSON.parse(raw) as {
      scope?: unknown; key?: unknown; created_at?: unknown; expires_at?: unknown; payload?: unknown
    };
    const now = Math.floor(Date.now() / 1000);
    if (record.scope !== "public-posts" || record.key !== key ||
        typeof record.created_at !== "number" || typeof record.expires_at !== "number" ||
        record.created_at > now + 60 || record.expires_at <= now ||
        record.expires_at - record.created_at > MAX_SNAPSHOT_TTL_MS / 1000 ||
        !validFeedPayload(record.payload)) return null;
    return record.payload;
  } catch {
    return null;
  }
}
