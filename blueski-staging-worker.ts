type StagingEnv = Record<string, unknown> & {
  TESTAGRAM_STAGING_ACCESS_TOKEN?: string;
  TESTAGRAM_BUILD_SHA?: string;
  TESTAGRAM_WORKER_SOURCE_FINGERPRINT?: string;
  TESTAGRAM_STAGING_MODE?: string;
  APP_CRYPTO_SECRET?: string;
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
 * It has no D1 binding and no scheduled handler; staging cannot read or mutate
 * existing account records or run production background jobs.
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
      const smokePath = path === "/__testagram/version" || path === "/health" || path === "/api/capabilities";
      if (!smokePath || (request.method !== "GET" && request.method !== "HEAD")) {
        return new Response("Not found", {
          status: 404,
          headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
        });
      }
    }
    if (path === "/__testagram/version" && request.method === "GET") {
      return jsonResponse({
        service: "blueski-api",
        buildSha: env.TESTAGRAM_BUILD_SHA || null,
        sourceFingerprint: env.TESTAGRAM_WORKER_SOURCE_FINGERPRINT || null,
      });
    }

    // Keep the isolated smoke contract local to the wrapper. This endpoint
    // deliberately exposes capability metadata only; it must not invoke Blogger
    // APIs, read member records, or depend on production D1 bindings.
    if (path === "/api/capabilities" && request.method === "GET") {
      return jsonResponse({
        service: "testagram-api",
        capabilities: {
          nativeTextPublishing: true,
          nativeMediaPublishing: true,
          bloggerImagePublishing: true,
          bloggerVideoPublishing: true,
          bloggerVideoDirectUpload: false,
          bloggerVideoEditorHandoff: true,
          combinedTextAndMediaPublishing: true,
          bloggerAccountSelection: true,
          mediaStorage: "creator-owned-blogger",
        },
      });
    }

    const { default: mainWorker } = await import("./worker/index.ts");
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
