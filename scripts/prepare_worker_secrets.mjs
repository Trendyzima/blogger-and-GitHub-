import { ECDH, createECDH, createPrivateKey, createPublicKey, timingSafeEqual } from "node:crypto";
import { writeFileSync } from "node:fs";
import { validateVapidKeyPair } from "../worker/webpush.ts";

const clean = (value) => String(value || "").replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, "\r").trim().replace(/^["']|["']$/g, "");
export function normalizePlatformBloggerBlogId(value) {
  const blogId = clean(value);
  if (!/^[0-9]{5,30}$/.test(blogId)) throw new Error("The existing platform BLOGGER_BLOG_ID must be a 5-30 digit Blogger ID.");
  return blogId;
}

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

export async function prepareWorkerSecrets(inventory, source, subject = "mailto:admin@blueski.top", warnings = []) {
  const names = new Set(inventory);
  const secrets = {};
  const needsBloggerClientId = !names.has("BLOGGER_CLIENT_ID");
  const needsBloggerClientSecret = !names.has("BLOGGER_CLIENT_SECRET");
  if (needsBloggerClientId || needsBloggerClientSecret) {
    const id = clean(source.BLOGGER_CLIENT_ID);
    const secret = clean(source.BLOGGER_CLIENT_SECRET);
    if (!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id) || !secret) {
      throw new Error("The existing Google OAuth credential pair is incomplete or malformed.");
    }
    // Validate the complete source pair, but stage only missing bindings.
    // Never replace the one half that already exists on the production Worker.
    if (needsBloggerClientId) secrets.BLOGGER_CLIENT_ID = id;
    if (needsBloggerClientSecret) secrets.BLOGGER_CLIENT_SECRET = secret;
  }
  if (!names.has("APP_CRYPTO_SECRET")) {
    const root = clean(source.APP_CRYPTO_SECRET);
    if (root.length < 32) throw new Error("The existing APP_CRYPTO_SECRET is unavailable or too short; refusing to generate or rotate an encryption root.");
    secrets.APP_CRYPTO_SECRET = root;
  }
  if (!names.has("GEMINI_API_KEY") && clean(source.GEMINI_API_KEY)) {
    secrets.GEMINI_API_KEY = clean(source.GEMINI_API_KEY);
  }

  // Team-owned VPS wake dispatch is independent of the sleeping VPS tunnel.
  // Preserve an existing Worker secret and stage only a configured source value.
  if (!names.has("BLUESKI_ACTIONS_WEBHOOK_TOKEN")) {
    const wakeToken = clean(source.BLUESKI_ACTIONS_WEBHOOK_TOKEN);
    if (wakeToken) {
      if (wakeToken.length < 20 || /\s/.test(wakeToken)) {
        throw new Error("BLUESKI_ACTIONS_WEBHOOK_TOKEN must be a non-whitespace token of at least 20 characters.");
      }
      secrets.BLUESKI_ACTIONS_WEBHOOK_TOKEN = wakeToken;
    } else {
      warnings.push("Automatic VPS wake dispatch remains disabled until BLUESKI_ACTIONS_WEBHOOK_TOKEN is configured.");
    }
  }

  // The journal is authenticated with a dedicated Cloudflare Access service token.
  // Existing target secrets are never overwritten; partial sets fail closed.
  const journalNames = [
    "D1_JOURNAL_ENABLED",
    "D1_JOURNAL_URL",
    "D1_JOURNAL_ACCESS_CLIENT_ID",
    "D1_JOURNAL_ACCESS_CLIENT_SECRET",
    "D1_JOURNAL_HMAC_KEY"
  ];
  const existingJournalCount = journalNames.filter((name) => names.has(name)).length;
  if (existingJournalCount !== 0 && existingJournalCount !== journalNames.length) {
    throw new Error("The production Worker has a partial D1 journal secret set; refusing to change it.");
  }
  if (existingJournalCount === 0) {
    const journalValues = Object.fromEntries(journalNames.map((name) => [name, clean(source[name])]));
    const suppliedJournalCount = journalNames.filter((name) => journalValues[name]).length;
    if (suppliedJournalCount !== 0 && suppliedJournalCount !== journalNames.length) {
      throw new Error("The D1 journal source secret set is incomplete; provide all five values or none.");
    }
    if (suppliedJournalCount === journalNames.length) {
      if (journalValues.D1_JOURNAL_ENABLED !== "true" ||
          journalValues.D1_JOURNAL_URL !== "https://ingest.blueski.top" ||
          /\s/.test(journalValues.D1_JOURNAL_ACCESS_CLIENT_ID) ||
          /\s/.test(journalValues.D1_JOURNAL_ACCESS_CLIENT_SECRET) ||
          Buffer.byteLength(journalValues.D1_JOURNAL_HMAC_KEY, "utf8") < 32) {
        throw new Error("The D1 journal source configuration is invalid; refusing to stage it.");
      }
      if (clean(source.VIDEO_INGEST_HMAC_KEY) && journalValues.D1_JOURNAL_HMAC_KEY === clean(source.VIDEO_INGEST_HMAC_KEY)) {
        throw new Error("D1 journal and video-ingest HMAC keys must be distinct.");
      }
      for (const name of journalNames) secrets[name] = journalValues[name];
    } else {
      warnings.push("D1 reaction continuity remains disabled until the complete D1_JOURNAL_* secret set is configured.");
    }
  }

  // Optional on-demand VPS video lane uses its dedicated Access service token.
  // Never replace an existing Worker secret; require the complete four-secret set.
  const vpsNames = [
    "VIDEO_INGEST_URL",
    "VIDEO_INGEST_ACCESS_CLIENT_ID",
    "VIDEO_INGEST_ACCESS_CLIENT_SECRET",
    "VIDEO_INGEST_HMAC_KEY"
  ];
  const existingVpsCount = vpsNames.filter((name) => names.has(name)).length;
  if (existingVpsCount !== 0 && existingVpsCount !== vpsNames.length) {
    throw new Error("The production Worker has a partial VPS ingestion secret set; refusing to change it.");
  }
  if (existingVpsCount === 0) {
    const vpsValues = Object.fromEntries(vpsNames.map((name) => [name, clean(source[name])]));
    const suppliedVpsCount = vpsNames.filter((name) => vpsValues[name]).length;
    if (suppliedVpsCount !== 0 && suppliedVpsCount !== vpsNames.length) {
      throw new Error("The VPS ingestion source secret set is incomplete; provide all four values or none.");
    }
    if (suppliedVpsCount === vpsNames.length) {
      if (vpsValues.VIDEO_INGEST_URL !== "https://ingest.blueski.top") {
        throw new Error("VIDEO_INGEST_URL must be the approved private HTTPS origin https://ingest.blueski.top.");
      }
      if (/\s/.test(vpsValues.VIDEO_INGEST_ACCESS_CLIENT_ID) ||
          /\s/.test(vpsValues.VIDEO_INGEST_ACCESS_CLIENT_SECRET)) {
        throw new Error("Video-ingest Access credentials must not contain whitespace.");
      }
      if (Buffer.byteLength(vpsValues.VIDEO_INGEST_HMAC_KEY, "utf8") < 32) {
        throw new Error("VIDEO_INGEST_HMAC_KEY must contain at least 32 UTF-8 bytes.");
      }
      secrets.VIDEO_INGEST_URL = vpsValues.VIDEO_INGEST_URL;
      secrets.VIDEO_INGEST_ACCESS_CLIENT_ID = vpsValues.VIDEO_INGEST_ACCESS_CLIENT_ID;
      if (clean(source.D1_JOURNAL_HMAC_KEY) && vpsValues.VIDEO_INGEST_HMAC_KEY === clean(source.D1_JOURNAL_HMAC_KEY)) {
        throw new Error("Video-ingest and D1 journal HMAC keys must be distinct.");
      }
      secrets.VIDEO_INGEST_ACCESS_CLIENT_SECRET = vpsValues.VIDEO_INGEST_ACCESS_CLIENT_SECRET;
      secrets.VIDEO_INGEST_HMAC_KEY = vpsValues.VIDEO_INGEST_HMAC_KEY;
    }
  }

  // Optional authenticated Instabox ActivityPub relay. Preserve existing
  // Worker bindings and reject partial source or target configurations.
  const relayNames = ["FEDERATION_RELAY_URL", "FEDERATION_RELAY_HMAC_KEY",
    "FEDERATION_RELAY_ACCESS_CLIENT_ID", "FEDERATION_RELAY_ACCESS_CLIENT_SECRET"];
  const existingRelayCount = relayNames.filter((name) => names.has(name)).length;
  if (existingRelayCount !== 0 && existingRelayCount !== relayNames.length) {
    throw new Error("The production Worker has a partial federation relay secret set; refusing to change it.");
  }
  if (existingRelayCount === 0) {
    const relayValues = Object.fromEntries(relayNames.map((name) => [name, clean(source[name])]));
    const suppliedRelayCount = relayNames.filter((name) => relayValues[name]).length;
    if (suppliedRelayCount !== 0 && suppliedRelayCount !== relayNames.length) {
      throw new Error("The federation relay source secret set is incomplete; provide all four values or none.");
    }
    if (suppliedRelayCount === relayNames.length) {
      if (relayValues.FEDERATION_RELAY_URL !== "https://ingest.blueski.top") {
        throw new Error("FEDERATION_RELAY_URL must be the approved private HTTPS origin https://ingest.blueski.top.");
      }
      if (Buffer.byteLength(relayValues.FEDERATION_RELAY_HMAC_KEY, "utf8") < 32) {
        throw new Error("FEDERATION_RELAY_HMAC_KEY must contain at least 32 UTF-8 bytes.");
      }
      if (relayValues.FEDERATION_RELAY_ACCESS_CLIENT_ID === clean(source.VIDEO_INGEST_ACCESS_CLIENT_ID) ||
          relayValues.FEDERATION_RELAY_ACCESS_CLIENT_SECRET === clean(source.VIDEO_INGEST_ACCESS_CLIENT_SECRET)) {
        throw new Error("Federation relay Access credentials must be distinct from video-ingest Access credentials.");
      }
      if (relayValues.FEDERATION_RELAY_HMAC_KEY === clean(source.VIDEO_INGEST_HMAC_KEY) ||
          relayValues.FEDERATION_RELAY_HMAC_KEY === clean(source.D1_JOURNAL_HMAC_KEY)) {
        throw new Error("Federation relay HMAC key must be distinct from video-ingest and D1 journal HMAC keys.");
      }
      if (/\s/.test(relayValues.FEDERATION_RELAY_ACCESS_CLIENT_ID) ||
          /\s/.test(relayValues.FEDERATION_RELAY_ACCESS_CLIENT_SECRET)) {
        throw new Error("Federation relay Access credentials must not contain whitespace.");
      }
      for (const name of relayNames) secrets[name] = relayValues[name];
    }
  }


  // Optional member-owned Blogger publish relay. This is a distinct Access/HMAC
  // identity from video ingestion, D1 journal and Federation; enable only on an
  // explicit manual deployment after all three dedicated credentials exist.
  const bloggerPublishNames = ["BLOGGER_PUBLISH_RELAY_ENABLED", "BLOGGER_PUBLISH_VPS_URL",
    "BLOGGER_PUBLISH_ACCESS_CLIENT_ID", "BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET", "BLOGGER_PUBLISH_HMAC_KEY"];
  const existingBloggerPublishCount = bloggerPublishNames.filter((name) => names.has(name)).length;
  if (existingBloggerPublishCount !== 0 && existingBloggerPublishCount !== bloggerPublishNames.length) {
    throw new Error("The production Worker has a partial Blogger publishing relay secret set; refusing to change it.");
  }
  const enableBloggerPublish = clean(source.ENABLE_BLOGGER_PUBLISH_RELAY) === "true";
  if (enableBloggerPublish && existingBloggerPublishCount === 0) {
    const values = {
      BLOGGER_PUBLISH_ACCESS_CLIENT_ID: clean(source.BLOGGER_PUBLISH_ACCESS_CLIENT_ID),
      BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: clean(source.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET),
      BLOGGER_PUBLISH_HMAC_KEY: clean(source.BLOGGER_PUBLISH_HMAC_KEY)
    };
    if (Object.values(values).some((value) => !value)) {
      throw new Error("Blogger publishing relay enablement requires all three dedicated Access/HMAC source secrets.");
    }
    if (values.BLOGGER_PUBLISH_ACCESS_CLIENT_ID.length < 20 || values.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET.length < 20 ||
        /\\s/.test(values.BLOGGER_PUBLISH_ACCESS_CLIENT_ID) || /\\s/.test(values.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET) ||
        Buffer.byteLength(values.BLOGGER_PUBLISH_HMAC_KEY, "utf8") < 32) {
      throw new Error("Blogger publishing relay Access credentials or HMAC key failed validation.");
    }
    const accessPairs = [
      [clean(source.VIDEO_INGEST_ACCESS_CLIENT_ID), clean(source.VIDEO_INGEST_ACCESS_CLIENT_SECRET)],
      [clean(source.D1_JOURNAL_ACCESS_CLIENT_ID), clean(source.D1_JOURNAL_ACCESS_CLIENT_SECRET)],
      [clean(source.FEDERATION_RELAY_ACCESS_CLIENT_ID), clean(source.FEDERATION_RELAY_ACCESS_CLIENT_SECRET)]
    ];
    if (accessPairs.some(([id, secret]) => (id && id === values.BLOGGER_PUBLISH_ACCESS_CLIENT_ID) ||
        (secret && secret === values.BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET))) {
      throw new Error("Blogger publishing relay Access credentials must be distinct from video-ingest, D1 journal and Federation credentials.");
    }
    if ([clean(source.VIDEO_INGEST_HMAC_KEY), clean(source.D1_JOURNAL_HMAC_KEY), clean(source.FEDERATION_RELAY_HMAC_KEY)]
        .some((key) => key && key === values.BLOGGER_PUBLISH_HMAC_KEY)) {
      throw new Error("Blogger publishing relay HMAC key must be distinct from video-ingest, D1 journal and Federation keys.");
    }
    secrets.BLOGGER_PUBLISH_RELAY_ENABLED = "true";
    secrets.BLOGGER_PUBLISH_VPS_URL = "https://ingest.blueski.top";
    for (const [name, value] of Object.entries(values)) secrets[name] = value;
  } else if (!enableBloggerPublish && existingBloggerPublishCount === 0) {
    const supplied = ["BLOGGER_PUBLISH_ACCESS_CLIENT_ID", "BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET", "BLOGGER_PUBLISH_HMAC_KEY"]
      .filter((name) => clean(source[name])).length;
    if (supplied !== 0 && supplied !== 3) {
      throw new Error("Blogger publishing relay source secrets are partial; provide all three or leave the relay disabled.");
    }
    warnings.push("Member-owned Blogger VPS publishing relay remains disabled until explicitly enabled with dedicated credentials.");
  }
  const hasPublic = names.has("VAPID_PUBLIC_KEY");
  const hasPrivate = names.has("VAPID_PRIVATE_KEY");
  if (hasPublic !== hasPrivate) {
    warnings.push("The Worker already has only one VAPID binding; preserving it and leaving Web Push unchanged.");
  } else if (!hasPublic) {
    const publicInput = clean(source.TESTAGRAM_VAPID_PUBLIC_KEY);
    const privateInput = clean(source.TESTAGRAM_VAPID_PRIVATE_KEY);
    if (!!publicInput !== !!privateInput) {
      warnings.push("The GitHub VAPID public/private source pair is incomplete; Web Push remains disabled and no VAPID binding was changed.");
    } else if (publicInput && privateInput) {
      try {
        const publicBytes = publicPoint(publicInput);
        const privateBytes = privateScalar(privateInput);
        if (privateBytes.length !== 32) throw new Error("invalid private scalar");
        const ecdh = createECDH("prime256v1");
        ecdh.setPrivateKey(privateBytes);
        const derived = ecdh.getPublicKey(undefined, "uncompressed");
        if (!timingSafeEqual(publicBytes, derived)) throw new Error("mismatched key pair");
        const publicKey = publicBytes.toString("base64url");
        const privateKey = privateBytes.toString("base64url");
        await validateVapidKeyPair(publicKey, privateKey, subject);
        secrets.VAPID_PUBLIC_KEY = publicKey;
        secrets.VAPID_PRIVATE_KEY = privateKey;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const reason = message.includes("mismatched key pair")
          ? "the public and private keys do not match"
          : message.includes("Public VAPID key")
            ? "the public key encoding is unsupported"
            : message.includes("Private VAPID key")
              ? "the private key encoding is unsupported"
              : message.includes("invalid private scalar")
                ? "the private key is not a valid 32-byte P-256 scalar"
                : "the normalized pair failed runtime Web Push validation";
        warnings.push("The existing GitHub VAPID source pair was not installed because " + reason + "; production push bindings remain unchanged.");
      }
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
  const warnings = [];
  const secrets = await prepareWorkerSecrets(inventory, process.env, undefined, warnings);
  writeFileSync(output, JSON.stringify(secrets), { mode: 0o600 });
  if (process.env.WORKER_SECRET_WARNINGS_OUTPUT) {
    writeFileSync(process.env.WORKER_SECRET_WARNINGS_OUTPUT, warnings.join("\n") + (warnings.length ? "\n" : ""), { mode: 0o600 });
  }
  console.log("Prepared " + Object.keys(secrets).length + " missing Worker binding(s): " + Object.keys(secrets).sort().join(", ") + ". Secret values were not logged.");
  for (const warning of warnings) console.log("WARN: " + warning);
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  await main();
}