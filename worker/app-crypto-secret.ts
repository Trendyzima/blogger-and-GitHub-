/**
 * Derive purpose-separated Worker keys from the dedicated, stable application
 * cryptographic root. Never substitute an OAuth client credential here:
 * changing an OAuth credential must not invalidate sessions or stored tokens.
 */
export interface AppCryptoEnvironment {
  APP_CRYPTO_SECRET: string;
}

export async function deriveAppCryptoSecret(
  env: AppCryptoEnvironment,
  purpose: string,
): Promise<Uint8Array> {
  const rootSecret = env?.APP_CRYPTO_SECRET;
  if (typeof rootSecret !== "string" || rootSecret.length === 0) {
    throw new Error("APP_CRYPTO_SECRET is required for cryptographic operations");
  }
  if (typeof purpose !== "string" || purpose.trim().length === 0) {
    throw new Error("A cryptographic key purpose is required");
  }

  const encoder = new TextEncoder();
  const root = await crypto.subtle.importKey(
    "raw",
    encoder.encode(rootSecret),
    "HKDF",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("flixnet-social-platform-v1"),
      info: encoder.encode("flixnet:" + purpose + ":v1"),
    },
    root,
    256,
  );
  return new Uint8Array(bits);
}
