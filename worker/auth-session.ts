import { deriveAppCryptoSecret } from "./app-crypto-secret.ts";

export type StatelessAuthTokenType = "web" | "access" | "refresh" | "mobile_code";

export type StatelessAuthClaims = {
  v: 2;
  typ: StatelessAuthTokenType;
  sub: string;
  iat: number;
  exp: number;
  jti: string;
  sid?: string;
  challenge?: string;
  redirect_uri?: string;
};

type AuthSigningEnv = { APP_CRYPTO_SECRET: string };

const encoder = new TextEncoder();
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)), c => c.charCodeAt(0));
};
const randomId = () => encode(crypto.getRandomValues(new Uint8Array(18)));

export function createAuthSessionId(): string {
  return randomId();
}

async function signingKey(env: AuthSigningEnv) {
  const raw = await deriveAppCryptoSecret(env, "session-signing");
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function createStatelessAuthToken(
  env: AuthSigningEnv,
  claims: Omit<StatelessAuthClaims, "v" | "jti" | "sid"> & { jti?: string; sid?: string },
): Promise<string> {
  if (!claims.sub || claims.sub.length > 160 || !Number.isSafeInteger(claims.iat) ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= claims.iat) {
    throw new Error("invalid_stateless_auth_claims");
  }
  const complete: StatelessAuthClaims = { ...claims, v: 2, jti: claims.jti || randomId(), sid: claims.sid || randomId() };
  const payload = encode(encoder.encode(JSON.stringify(complete)));
  const message = "v2." + payload;
  const signature = encode(new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(env), encoder.encode(message))));
  return message + "." + signature;
}

export async function verifyStatelessAuthToken(
  env: AuthSigningEnv,
  token: string,
  expectedType: StatelessAuthTokenType,
  now = Math.floor(Date.now() / 1000),
): Promise<StatelessAuthClaims | null> {
  if (token.length < 80 || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v2") return null;
  const message = parts[0] + "." + parts[1];
  try {
    const expected = new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(env), encoder.encode(message)));
    const supplied = decode(parts[2]);
    if (expected.length !== supplied.length) return null;
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= expected[i] ^ supplied[i];
    if (mismatch !== 0) return null;
    const claims = JSON.parse(new TextDecoder().decode(decode(parts[1]))) as StatelessAuthClaims;
    const maxLifetime = expectedType === "mobile_code" ? 90 : expectedType === "access" ? 900 : 3600;
    if (claims.v !== 2 || claims.typ !== expectedType || !claims.sub ||
        !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
        claims.iat > now + 60 || claims.exp <= now || claims.exp <= claims.iat ||
        claims.exp - claims.iat > maxLifetime ||
        typeof claims.jti !== "string" || claims.jti.length < 16 ||
        (claims.sid !== undefined && (typeof claims.sid !== "string" || claims.sid.length < 16 || claims.sid.length > 128))) return null;
    return claims;
  } catch {
    return null;
  }
}
