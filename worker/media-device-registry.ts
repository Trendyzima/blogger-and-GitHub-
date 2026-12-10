export function isValidMediaDeviceId(value: unknown): value is string {
  return typeof value === "string" && /^tgd_[A-Za-z0-9_-]{24}$/.test(value);
}

/** Accept only an EC P-256 public key; reject private JWK material. */
export async function normalizeMediaDevicePublicKey(value: unknown): Promise<JsonWebKey | null> {
  if (!value || typeof value !== "object") return null;
  const jwk = value as Record<string, unknown>;
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.x !== "string" ||
      typeof jwk.y !== "string" || "d" in jwk ||
      !/^[A-Za-z0-9_-]{43}$/.test(jwk.x) || !/^[A-Za-z0-9_-]{43}$/.test(jwk.y)) return null;
  const normalized: JsonWebKey = { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, ext: true, key_ops: [] };
  try {
    await crypto.subtle.importKey("jwk", normalized, { name: "ECDH", namedCurve: "P-256" }, false, []);
    return normalized;
  } catch {
    return null;
  }
}

export async function fingerprintMediaDevicePublicKey(publicKey: JsonWebKey): Promise<string> {
  const canonical = JSON.stringify({ kty: publicKey.kty, crv: publicKey.crv, x: publicKey.x, y: publicKey.y });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

