const encoder = new TextEncoder();
function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}
function encodeBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function encodeJson(value: unknown): string { return encodeBase64Url(encoder.encode(JSON.stringify(value))); }

export function isSupportedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return host === "fcm.googleapis.com"
      || host === "updates.push.services.mozilla.com"
      || host === "web.push.apple.com"
      || host.endsWith(".notify.windows.com");
  } catch { return false; }
}

export async function createVapidToken(endpoint: string, publicKey: string, privateKey: string, subject: string, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  if (!isSupportedPushEndpoint(endpoint)) throw new Error("Unsupported Web Push endpoint host.");
  if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) throw new Error("VAPID subject must be a mailto: or HTTPS contact URI.");
  const publicBytes = decodeBase64Url(publicKey), privateBytes = decodeBase64Url(privateKey);
  if (publicBytes.length !== 65 || publicBytes[0] !== 4 || privateBytes.length !== 32) throw new Error("Invalid VAPID P-256 key material.");
  const jwk: JsonWebKey = { kty: "EC", crv: "P-256", x: encodeBase64Url(publicBytes.slice(1, 33)), y: encodeBase64Url(publicBytes.slice(33, 65)), d: encodeBase64Url(privateBytes), ext: true, key_ops: ["sign"] };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = encodeJson({ typ: "JWT", alg: "ES256" }), claims = encodeJson({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 60 * 60, sub: subject });
  const unsigned = header + "." + claims;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned)));
  if (signature.length !== 64) throw new Error("WebCrypto returned an unexpected ES256 signature.");
  return unsigned + "." + encodeBase64Url(signature);
}

export async function sendWebPush(endpoint: string, publicKey: string, privateKey: string, subject: string): Promise<number> {
  const token = await createVapidToken(endpoint, publicKey, privateKey, subject);
  const response = await fetch(endpoint, { method: "POST", headers: { authorization: "vapid t=" + token + ", k=" + publicKey, ttl: "86400", urgency: "normal" }, redirect: "manual" });
  return response.status;
}

export async function validateVapidKeyPair(publicKey: string, privateKey: string, subject: string): Promise<void> {
  const endpoint = "https://fcm.googleapis.com/";
  let token: string;
  try {
    token = await createVapidToken(endpoint, publicKey, privateKey, subject);
  } catch {
    throw new Error("Invalid or mismatched VAPID key pair.");
  }
  const [header, payload, signature] = token.split(".");
  const publicBytes = decodeBase64Url(publicKey);
  const key = await crypto.subtle.importKey("raw", publicBytes, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, decodeBase64Url(signature), encoder.encode(header + "." + payload),
  );
  if (!valid) throw new Error("Invalid or mismatched VAPID key pair.");
}
