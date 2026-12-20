const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
const ALLOWED_HEADERS = new Set([
  "content-type", "authorization", "cache-control", "x-requested-with",
  "x-csrf-token", "idempotency-key", "x-blog-id", "x-media-kind",
  "x-media-title", "x-media-alt-text", "x-media-filename", "x-media-size",
  "x-upload-fingerprint", "content-range",
]);
const EXPOSED_HEADERS = "content-length, content-type, etag, x-request-id, content-range, accept-ranges";

function canonicalOrigin(value: string): string | null {
  if (!value || value === "null" || value !== value.trim()) return null;
  try {
    const parsed = new URL(value);
    if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
        parsed.username || parsed.password || parsed.origin === "null" ||
        parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isAllowedOrigin(origin: string, configuredOrigin: string, publicHandleOrigin = ""): boolean {
  const candidate = canonicalOrigin(origin);
  if (!candidate) return false;
  const allowed = new Set(
    [configuredOrigin, publicHandleOrigin]
      .map(value => canonicalOrigin(value))
      .filter((value): value is string => value !== null),
  );
  for (const value of [...allowed]) {
    const parsed = new URL(value);
    if (parsed.hostname.startsWith("www.")) continue;
    allowed.add(parsed.protocol + "//www." + parsed.host);
  }
  // Keep the former public origin available during the domain transition.
  allowed.add("https://blueski.top");
  allowed.add("https://www.blueski.top");
  return allowed.has(candidate);
}

function appendVary(headers: Headers, values: string[]) {
  const current = (headers.get("vary") || "").split(",").map(value => value.trim()).filter(Boolean);
  const merged = new Map(current.map(value => [value.toLowerCase(), value]));
  for (const value of values) merged.set(value.toLowerCase(), value);
  headers.set("vary", [...merged.values()].join(", "));
}

export function corsHeaders(request: Request, configuredOrigin: string, publicHandleOrigin = ""): Headers {
  const headers = new Headers();
  const origin = request.headers.get("Origin") || "";
  if (!isAllowedOrigin(origin, configuredOrigin, publicHandleOrigin)) return headers;

  const requestedMethod = (request.headers.get("Access-Control-Request-Method") || "").toUpperCase();
  const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") || "")
    .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);

  if (request.method === "OPTIONS") {
    if (requestedMethod && !ALLOWED_METHODS.has(requestedMethod)) return headers;
    if (requestedHeaders.some(value => !ALLOWED_HEADERS.has(value))) return headers;
  }

  headers.set("access-control-allow-origin", canonicalOrigin(origin)!);
  headers.set("access-control-allow-credentials", "true");
  headers.set("access-control-allow-methods", requestedMethod || [...ALLOWED_METHODS].join(", "));
  headers.set("access-control-allow-headers", requestedHeaders.length
    ? requestedHeaders.join(", ")
    : [...ALLOWED_HEADERS].join(", "));
  headers.set("access-control-max-age", "600");
  headers.set("access-control-expose-headers", EXPOSED_HEADERS);
  appendVary(headers, ["Origin", "Access-Control-Request-Method", "Access-Control-Request-Headers"]);
  return headers;
}

export function withCorsResponse(response: Response, request: Request, configuredOrigin: string, publicHandleOrigin = ""): Response {
  const headers = new Headers(response.headers);
  const policy = corsHeaders(request, configuredOrigin, publicHandleOrigin);
  for (const [name, value] of policy) {
    if (name.toLowerCase() !== "vary") headers.set(name, value);
  }
  const policyVary = (policy.get("vary") || "").split(",").map(value => value.trim()).filter(Boolean);
  if (request.headers.has("Origin")) appendVary(headers, ["Origin", ...policyVary]);
  else if (policyVary.length) appendVary(headers, policyVary);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
