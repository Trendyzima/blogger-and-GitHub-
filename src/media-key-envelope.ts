/**
 * Per-device envelope for a Testagram media content key.
 * ECDH P-256 + HKDF-SHA-256 derives a one-use AES-256-GCM wrapping key.
 * Device private keys are non-extractable after creation; this module never
 * sends private keys or raw content keys to the API.
 */
export type MediaDeviceIdentity = {
  deviceId: string;
  publicKey: JsonWebKey;
  privateKey: CryptoKey;
};

export type MediaKeyEnvelope = {
  version: 1;
  algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM";
  assetId: string;
  recipientDeviceId: string;
  ephemeralPublicKey: JsonWebKey;
  salt: string;
  nonce: string;
  wrappedKey: string;
};

const encoder = new TextEncoder();

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer as ArrayBuffer;
}
const INFO_PREFIX = "testagram-media-key-envelope:v1:";

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length > 4096) throw new TypeError("Invalid key envelope encoding");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

function envelopeInfo(assetId: string, deviceId: string): Uint8Array {
  if (!/^[a-f0-9]{32}$/.test(assetId)) throw new TypeError("Invalid media asset identifier");
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(deviceId)) throw new TypeError("Invalid recipient device identifier");
  return encoder.encode(INFO_PREFIX + assetId + ":" + deviceId);
}

export async function createMediaDeviceIdentity(): Promise<MediaDeviceIdentity> {
  // WebCrypto keeps the private half non-extractable while the public half
  // remains exportable for registration. No private JWK is ever created.
  const generated = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) as CryptoKeyPair;
  const publicKey = await crypto.subtle.exportKey("jwk", generated.publicKey);
  if (generated.privateKey.extractable) throw new Error("Browser did not create a non-extractable media device key");
  return { deviceId: "tgd_" + base64url(crypto.getRandomValues(new Uint8Array(18))), publicKey, privateKey: generated.privateKey };
}

async function deriveWrappingKey(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
  salt: Uint8Array,
  info: Uint8Array,
): Promise<CryptoKey> {
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: asArrayBuffer(salt), info: asArrayBuffer(info) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function validatePublicJwk(jwk: JsonWebKey): void {
  if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || typeof jwk.x !== "string" || typeof jwk.y !== "string" || "d" in jwk) {
    throw new TypeError("Recipient key must be a public P-256 ECDH key");
  }
}

export async function createMediaKeyEnvelope(
  contentKey: CryptoKey,
  recipient: { deviceId: string; publicKey: JsonWebKey },
  assetId: string,
): Promise<MediaKeyEnvelope> {
  const info = envelopeInfo(assetId, recipient.deviceId);
  validatePublicJwk(recipient.publicKey);
  const recipientPublicKey = await crypto.subtle.importKey(
    "jwk", recipient.publicKey, { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  const ephemeral = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const ephemeralPublicKey = await crypto.subtle.exportKey("jwk", ephemeral.publicKey);
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const wrappingKey = await deriveWrappingKey(ephemeral.privateKey, recipientPublicKey, salt, info);
  const rawContentKey = new Uint8Array(await crypto.subtle.exportKey("raw", contentKey));
  if (rawContentKey.byteLength !== 32) throw new TypeError("Media content key must be AES-256");
  const wrappedKey = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: asArrayBuffer(nonce), additionalData: asArrayBuffer(info), tagLength: 128 },
    wrappingKey,
    asArrayBuffer(rawContentKey),
  );
  rawContentKey.fill(0);
  return {
    version: 1,
    algorithm: "ECDH-P256/HKDF-SHA256/AES-256-GCM",
    assetId,
    recipientDeviceId: recipient.deviceId,
    ephemeralPublicKey,
    salt: base64url(salt),
    nonce: base64url(nonce),
    wrappedKey: base64url(new Uint8Array(wrappedKey)),
  };
}

export async function unwrapMediaKeyEnvelope(
  envelope: MediaKeyEnvelope,
  identity: Pick<MediaDeviceIdentity, "deviceId" | "privateKey">,
): Promise<CryptoKey> {
  if (envelope.version !== 1 || envelope.algorithm !== "ECDH-P256/HKDF-SHA256/AES-256-GCM" ||
      envelope.recipientDeviceId !== identity.deviceId) {
    throw new TypeError("Media key envelope is not addressed to this device");
  }
  const info = envelopeInfo(envelope.assetId, identity.deviceId);
  validatePublicJwk(envelope.ephemeralPublicKey);
  const ephemeralPublicKey = await crypto.subtle.importKey(
    "jwk", envelope.ephemeralPublicKey, { name: "ECDH", namedCurve: "P-256" }, false, [],
  );
  const salt = fromBase64url(envelope.salt);
  const nonce = fromBase64url(envelope.nonce);
  const wrappedKey = fromBase64url(envelope.wrappedKey);
  if (salt.byteLength !== 32 || nonce.byteLength !== 12 || wrappedKey.byteLength !== 48) {
    throw new TypeError("Media key envelope has invalid cryptographic lengths");
  }
  const wrappingKey = await deriveWrappingKey(identity.privateKey, ephemeralPublicKey, salt, info);
  const rawKey = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: asArrayBuffer(nonce), additionalData: asArrayBuffer(info), tagLength: 128 },
    wrappingKey,
    asArrayBuffer(wrappedKey),
  );
  if (rawKey.byteLength !== 32) throw new TypeError("Unwrapped media key has an invalid length");
  return crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
}

