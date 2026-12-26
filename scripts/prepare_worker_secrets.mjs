import { ECDH, createECDH, createPrivateKey, createPublicKey, timingSafeEqual } from "node:crypto";
import { writeFileSync } from "node:fs";
import { validateVapidKeyPair } from "../worker/webpush.ts";

const clean = (value) => String(value || "").trim().replace(/^["']|["']$/g, "");

function decode(value) {
  const normalized = clean(value).replace(/\s+/g, "");
  if (/^0x[0-9a-f]+$/i.test(normalized)) return Buffer.from(normalized.slice(2), "hex");
  if (/^(?:04)?[0-9a-f]{128,130}$/i.test(normalized)) {
    return Buffer.from(normalized.length === 128 ? "04" + normalized : normalized, "hex");
  }
  if (/^[0-9a-f]{64}$/i.test(normalized)) return Buffer.from(normalized, "hex");
  return Buffer.from(normalized, "base64url");
}

function privateScalar(value) {
  const input = clean(value);
  if (input.includes("-----BEGIN")) {
    const jwk = createPrivateKey(input).export({ format: "jwk" });
    if (jwk.kty === "EC" && jwk.crv === "P-256" && jwk.d) return Buffer.from(jwk.d, "base64url");
  }
  const bytes = decode(input);
  if (bytes.length === 32) return bytes;
  for (const type of ["pkcs8", "sec1"]) {
    try {
      const jwk = createPrivateKey({ key: bytes, format: "der", type }).export({ format: "jwk" });
      if (jwk.kty === "EC" && jwk.crv === "P-256" && jwk.d) return Buffer.from(jwk.d, "base64url");
    } catch {}
  }
  throw new Error("Private VAPID key is not a supported P-256 scalar or EC private key.");
}

function publicPoint(value) {
  const input = clean(value);
  if (input.includes("-----BEGIN")) {
    const jwk = createPublicKey(input).export({ format: "jwk" });
    if (jwk.kty === "EC" && jwk.crv === "P-256" && jwk.x && jwk.y) {
      return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
    }
  }
  let bytes = decode(input);
  if (bytes.length === 33 && (bytes[0] === 2 || bytes[0] === 3)) {
    bytes = Buffer.from(ECDH.convertKey(bytes, "prime256v1", undefined, undefined, "uncompressed"));
  } else if (bytes.length === 64) {
    bytes = Buffer.concat([Buffer.from([4]), bytes]);
  } else if (bytes.length !== 65 || bytes[0] !== 4) {
    try {
      const jwk = createPublicKey({ key: bytes, format: "der", type: "spki" }).export({ format: "jwk" });
      if (jwk.kty === "EC" && jwk.crv === "P-256" && jwk.x && jwk.y) {
        bytes = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]);
      }
    } catch {}
  }
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error("Public VAPID key is not a supported P-256 point or SPKI key.");
  return bytes;
}

export async function prepareWorkerSecrets(inventory, source, subject = "mailto:admin@blueski.top") {
  const names = new Set(inventory);
  const secrets = {};
  if (!names.has("BLOGGER_CLIENT_ID") || !names.has("BLOGGER_CLIENT_SECRET")) {
    const id = clean(source.BLOGGER_CLIENT_ID);
    const secret = clean(source.BLOGGER_CLIENT_SECRET);
    if (!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id) || !secret) {
      throw new Error("The existing Google OAuth credential pair is incomplete or malformed.");
    }
    secrets.BLOGGER_CLIENT_ID = id;
    secrets.BLOGGER_CLIENT_SECRET = secret;
  }
  if (!names.has("APP_CRYPTO_SECRET")) {
    const root = clean(source.APP_CRYPTO_SECRET);
    if (root.length < 32) throw new Error("The existing APP_CRYPTO_SECRET is unavailable or too short; refusing to generate or rotate an encryption root.");
    secrets.APP_CRYPTO_SECRET = root;
  }
  if (!names.has("GEMINI_API_KEY") && clean(source.GEMINI_API_KEY)) {
    secrets.GEMINI_API_KEY = clean(source.GEMINI_API_KEY);
  }

  const hasPublic = names.has("VAPID_PUBLIC_KEY");
  const hasPrivate = names.has("VAPID_PRIVATE_KEY");
  if (hasPublic !== hasPrivate) {
    throw new Error("The Worker has only one VAPID key. Refusing to mix it with an unreadable GitHub key.");
  }
  if (!hasPublic) {
    const publicInput = clean(source.TESTAGRAM_VAPID_PUBLIC_KEY);
    const privateInput = clean(source.TESTAGRAM_VAPID_PRIVATE_KEY);
    if (!!publicInput !== !!privateInput) throw new Error("The existing GitHub VAPID public/private credentials must be supplied together.");
    if (publicInput && privateInput) {
      const publicBytes = publicPoint(publicInput);
      const privateBytes = privateScalar(privateInput);
      if (privateBytes.length !== 32) throw new Error("Private VAPID key is not a 32-byte P-256 scalar.");
      const ecdh = createECDH("prime256v1");
      ecdh.setPrivateKey(privateBytes);
      const derived = ecdh.getPublicKey(undefined, "uncompressed");
      if (!timingSafeEqual(publicBytes, derived)) throw new Error("The existing VAPID public/private keys do not match.");
      const publicKey = publicBytes.toString("base64url");
      const privateKey = privateBytes.toString("base64url");
      await validateVapidKeyPair(publicKey, privateKey, subject);
      secrets.VAPID_PUBLIC_KEY = publicKey;
      secrets.VAPID_PRIVATE_KEY = privateKey;
    }
  }
  return secrets;
}

async function main() {
  const inventory = JSON.parse(process.env.WORKER_SECRET_INVENTORY_JSON || "[]");
  if (!Array.isArray(inventory) || inventory.some((name) => typeof name !== "string")) {
    throw new Error("Worker secret inventory must be a JSON array of secret names.");
  }
  const output = process.env.WORKER_SECRET_OUTPUT;
  if (!output) throw new Error("WORKER_SECRET_OUTPUT is required.");
  const secrets = await prepareWorkerSecrets(inventory, process.env);
  writeFileSync(output, JSON.stringify(secrets), { mode: 0o600 });
  console.log("Prepared " + Object.keys(secrets).length + " missing Worker binding(s): " + Object.keys(secrets).sort().join(", ") + ". Secret values were not logged.");
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  await main();
}
