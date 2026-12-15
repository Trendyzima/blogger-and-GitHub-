export type VerifiedGoogleIdentity = {
  sub: string;
  email: string;
  email_verified: boolean;
  aud: string | string[];
  iss: string;
  exp: number;
  iat: number;
  name?: string;
  picture?: string;
  locale?: string;
};

type GoogleJwk = JsonWebKey & {
  kid?: string;
  kty?: string;
  use?: string;
  alg?: string;
};

let cachedGoogleKeys: { keys: GoogleJwk[]; expiresAt: number } | null = null;
let googleKeysRequest: Promise<GoogleJwk[]> | null = null;

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function decodeJsonSegment<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

async function googleSigningKeys(fetcher: typeof fetch, forceRefresh = false): Promise<GoogleJwk[]> {
  if (!forceRefresh && cachedGoogleKeys && cachedGoogleKeys.expiresAt > Date.now()) return cachedGoogleKeys.keys;
  if (!forceRefresh && googleKeysRequest) return googleKeysRequest;
  const request = (async () => {
    const response = await fetcher("https://www.googleapis.com/oauth2/v3/certs", {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Google signing keys are temporarily unavailable");
    const body = await response.json() as { keys?: GoogleJwk[] };
    if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error("Google returned an invalid signing-key set");
    const maxAge = Number(response.headers.get("cache-control")?.match(/max-age=(\\d+)/i)?.[1] || 300);
    cachedGoogleKeys = { keys: body.keys, expiresAt: Date.now() + Math.max(60, Math.min(maxAge, 21600)) * 1000 };
    return body.keys;
  })();
  googleKeysRequest = request;
  try {
    return await request;
  } finally {
    if (googleKeysRequest === request) googleKeysRequest = null;
  }
}

/**
 * Verify Google ID tokens locally with Google's published signing keys.
 * The tokeninfo endpoint is intentionally not used for production auth.
 */
export async function verifyGoogleIdToken(
  token: string,
  expectedAudience: string,
  fetcher: typeof fetch = fetch,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<VerifiedGoogleIdentity> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !part)) throw new Error("Google ID token is malformed");
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJsonSegment<{ alg?: string; kid?: string }>(encodedHeader);
  const claims = decodeJsonSegment<Partial<VerifiedGoogleIdentity>>(encodedPayload);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Google ID token signing algorithm is not accepted");
  const audienceMatches = typeof claims.aud === "string"
    ? claims.aud === expectedAudience
    : Array.isArray(claims.aud) && claims.aud.includes(expectedAudience);
  const issuerMatches = claims.iss === "accounts.google.com" || claims.iss === "https://accounts.google.com";
  if (!audienceMatches || !issuerMatches || !claims.sub || !claims.email ||
      !(claims.email_verified === true) || !Number.isFinite(Number(claims.exp)) ||
      Number(claims.exp) <= nowSeconds || !Number.isFinite(Number(claims.iat)) ||
      Number(claims.iat) > nowSeconds + 60) {
    throw new Error("Google ID token claims are invalid or expired");
  }
  let keys = await googleSigningKeys(fetcher);
  let jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && (!key.use || key.use === "sig"));
  if (!jwk) {
    keys = await googleSigningKeys(fetcher, true);
    jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && (!key.use || key.use === "sig"));
  }
  if (!jwk) throw new Error("Google ID token signing key was not found");
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signedBytes = new TextEncoder().encode(encodedHeader + "." + encodedPayload);
  const validSignature = await crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    publicKey,
    decodeBase64Url(encodedSignature),
    signedBytes,
  );
  if (!validSignature) throw new Error("Google ID token signature is invalid");
  return {
    sub: String(claims.sub),
    email: String(claims.email).trim().toLowerCase(),
    email_verified: true,
    aud: claims.aud as string | string[],
    iss: String(claims.iss),
    exp: Number(claims.exp),
    iat: Number(claims.iat),
    name: typeof claims.name === "string" ? claims.name : undefined,
    picture: typeof claims.picture === "string" ? claims.picture : undefined,
    locale: typeof claims.locale === "string" ? claims.locale : undefined,
  };
}
