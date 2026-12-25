import mainWorker from "./worker/index.ts";

type StagingEnv = Record<string, unknown> & {
  TESTAGRAM_STAGING_ACCESS_TOKEN?: string;
  TESTAGRAM_BUILD_SHA?: string;
  TESTAGRAM_WORKER_SOURCE_FINGERPRINT?: string;
  TESTAGRAM_STAGING_MODE?: string;
  APP_CRYPTO_SECRET?: string;
  DB?: { prepare(query: string): { first<T>(): Promise<T | null> } };
};

function stagingRequestAuthorized(request: Request, env: StagingEnv): boolean {
  const token = String(env.TESTAGRAM_STAGING_ACCESS_TOKEN || "");
  if (!token) return false;
  const expected = new TextEncoder().encode("Bearer " + token);
  const actual = new TextEncoder().encode(request.headers.get("authorization") || "");
  if (expected.length !== actual.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index++) mismatch |= expected[index] ^ actual[index];
  return mismatch === 0;
}

async function verifyExistingCryptoRoot(env: StagingEnv): Promise<Response> {
  if (!env.DB || !env.APP_CRYPTO_SECRET) {
    return jsonResponse({ compatible: false, reason: "crypto_or_d1_binding_missing" }, 503);
  }

  const sources = [
    ["oauth_credentials", "SELECT encrypted_refresh_token AS value FROM oauth_credentials WHERE encrypted_refresh_token IS NOT NULL AND encrypted_refresh_token<>'' LIMIT 1"],
    ["blogger_mail_credentials", "SELECT encrypted_refresh_token AS value FROM blogger_mail_credentials WHERE encrypted_refresh_token IS NOT NULL AND encrypted_refresh_token<>'' LIMIT 1"],
    ["youtube_connections", "SELECT encrypted_refresh_token AS value FROM youtube_connections WHERE encrypted_refresh_token IS NOT NULL AND encrypted_refresh_token<>'' LIMIT 1"],
  ] as const;

  let encrypted: string | null = null;
  let source = "";
  for (const [table, sql] of sources) {
    try {
      const row = await env.DB.prepare(sql).first<{ value: string }>();
      if (row?.value) {
        encrypted = row.value;
        source = table;
        break;
      }
    } catch {
      // A not-yet-created optional credential table is not a crypto fixture.
    }
  }
  if (!encrypted) return jsonResponse({ compatible: false, reason: "no_existing_encrypted_credential_fixture" }, 409);

  try {
    const encoder = new TextEncoder();
    const root = await crypto.subtle.importKey("raw", encoder.encode(env.APP_CRYPTO_SECRET), "HKDF", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("flixnet-social-platform-v1"),
      info: encoder.encode("flixnet:oauth-token-encryption:v1"),
    }, root, 256);
    const key = await crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
    const normalized = encrypted.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (bytes.length < 29) throw new Error("invalid_ciphertext");
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    const plaintextBytes = new Uint8Array(plaintext);
    if (plaintextBytes.length === 0) throw new Error("empty_plaintext");
    plaintextBytes.fill(0);
    return jsonResponse({ compatible: true, source });
  } catch {
    return jsonResponse({ compatible: false, reason: "existing_credential_decryption_failed" }, 409);
  }
}

function jsonResponse(value: unknown, status = 200, headers?: HeadersInit): Response {
  const resultHeaders = new Headers(headers);
  resultHeaders.set("content-type", "application/json; charset=utf-8");
  resultHeaders.set("cache-control", "no-store");
  return new Response(JSON.stringify(value), { status, headers: resultHeaders });
}

/**
 * Private staging entrypoint for blueski-api.
 *
 * This wrapper deliberately lives outside worker/ so staging-only identity and
 * access controls do not change the authoritative production Worker fingerprint.
 * It has no scheduled handler; staging must never run production background jobs
 * against the shared flixnet-social database.
 */
export default {
  async fetch(request: Request, env: StagingEnv, ctx: ExecutionContext): Promise<Response> {
    if (!stagingRequestAuthorized(request, env)) {
      return new Response("Not found", {
        status: 404,
        headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
      });
    }

    const path = new URL(request.url).pathname;
    if (env.TESTAGRAM_STAGING_MODE === "true") {
      const smokePath = path === "/__testagram/version" || path === "/health" || path === "/api/capabilities" || path === "/__testagram/crypto-compat";
      if (!smokePath || (request.method !== "GET" && request.method !== "HEAD")) {
        return new Response("Not found", {
          status: 404,
          headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
        });
      }
    }
    if (path === "/__testagram/crypto-compat" && request.method === "GET") return verifyExistingCryptoRoot(env);

    if (path === "/__testagram/version" && request.method === "GET") {
      return jsonResponse({
        service: "blueski-api",
        buildSha: env.TESTAGRAM_BUILD_SHA || null,
        sourceFingerprint: env.TESTAGRAM_WORKER_SOURCE_FINGERPRINT || null,
      });
    }

    const response = await mainWorker.fetch(request, env as never, ctx);
    if (path !== "/health") return response;

    const payload = await response.clone().json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return jsonResponse({ ...(payload as Record<string, unknown>), service: "blueski-api" }, response.status, headers);
  },
};
