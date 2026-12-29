import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { deriveAppCryptoSecret } from "../worker/app-crypto-secret.ts";
import { prepareWorkerSecrets } from "../scripts/prepare_worker_secrets.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const encoder = new TextEncoder();
const root = "test-only-dedicated-app-crypto-root-with-adequate-test-entropy";

test("dedicated root derives stable, purpose-separated 256-bit keys", async () => {
  const env = { APP_CRYPTO_SECRET: root };
  const first = await deriveAppCryptoSecret(env, "session-signing");
  const repeated = await deriveAppCryptoSecret(env, "session-signing");
  const encryption = await deriveAppCryptoSecret(env, "oauth-token-encryption");
  assert.equal(first.byteLength, 32);
  assert.deepEqual(first, repeated);
  assert.notDeepEqual(first, encryption);
});

test("missing or empty dedicated root fails closed without OAuth fallback", async () => {
  for (const env of [
    undefined,
    {},
    { APP_CRYPTO_SECRET: undefined },
    { APP_CRYPTO_SECRET: "" },
  ]) {
    await assert.rejects(
      () => deriveAppCryptoSecret(env, "session-signing"),
      /APP_CRYPTO_SECRET is required/,
    );
  }
  await assert.rejects(
    () => deriveAppCryptoSecret({ APP_CRYPTO_SECRET: root }, ""),
    /purpose is required/,
  );
});

test("derived session-signing and OAuth-encryption keys perform authenticated crypto", async () => {
  const env = { APP_CRYPTO_SECRET: root };
  const signingBytes = await deriveAppCryptoSecret(env, "session-signing");
  const signingKey = await crypto.subtle.importKey(
    "raw", signingBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"],
  );
  const signature = await crypto.subtle.sign("HMAC", signingKey, encoder.encode("session-id"));
  assert.equal(await crypto.subtle.verify("HMAC", signingKey, signature, encoder.encode("session-id")), true);
  assert.equal(await crypto.subtle.verify("HMAC", signingKey, signature, encoder.encode("other-session")), false);

  const encryptionBytes = await deriveAppCryptoSecret(env, "oauth-token-encryption");
  const encryptionKey = await crypto.subtle.importKey("raw", encryptionBytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode("test-only-refresh-token");
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, encryptionKey, plaintext);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, encryptionKey, ciphertext);
  assert.equal(new TextDecoder().decode(decrypted), "test-only-refresh-token");

  const otherRoot = await deriveAppCryptoSecret({ APP_CRYPTO_SECRET: root + "-different" }, "oauth-token-encryption");
  const wrongKey = await crypto.subtle.importKey("raw", otherRoot, "AES-GCM", false, ["decrypt"]);
  await assert.rejects(() => crypto.subtle.decrypt({ name: "AES-GCM", iv }, wrongKey, ciphertext));
});

test("Worker crypto requires the dedicated root but Wrangler deployment does not gate on it", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  const config = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const deploy = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
  assert.match(worker, /APP_CRYPTO_SECRET:\s*string\b/);
  assert.match(worker, /cryptoConfigurationDiagnostic\(e\)/);
  assert.match(worker, /app_crypto_secret is required.*app_crypto_secret_missing/);
  assert.match(worker, /cryptoUnavailable\?503:500/);
  assert.match(worker, /failureStage:"cryptographic_configuration"/);
  const audit = readFileSync(new URL("../.github/workflows/crypto-root-audit.yml", import.meta.url), "utf8");
  assert.match(audit, /npx wrangler secret list/);
  assert.match(audit, /https:\/\/api\.blueski\.top\/health/);
  assert.match(audit, /restore-existing-root:/);
  assert.match(audit, /github.event_name == 'push'/);
  assert.match(audit, /APP_CRYPTO_SECRET is already present on the live API Worker; preserving it without overwrite/);
  assert.match(audit, /wrangler secret put APP_CRYPTO_SECRET/);
  assert.match(audit, /Cookie: flixnet_session=crypto-audit-probe\.invalid/);
  assert.match(audit, /Anonymous \/api\/me HMAC session probe/);
  assert.match(audit, /Live Worker immutable identity HTTP status=/);
  assert.match(audit, /currentMainMatch/);
  assert.match(audit, /Post-restore anonymous \/api\/me HMAC probe/);
  assert.match(audit, /Post-restore live Worker immutable identity HTTP status=/);
  assert.match(audit, /api\/public\/posts\?maxResults=1/);
  assert.match(audit, /Public feed index HTTP status=/);
  assert.match(audit, /Live \/health HTTP status=/);
  assert.match(audit, /Public feed index HTTP status=/);
  assert.doesNotMatch(audit, /wrangler deploy/);
  assert.match(worker, /deriveAppCryptoSecret\(env,/);
  assert.match(worker, /if\(p===\"\/health\"\)\{try\{await sign\([\s\S]*?await aes\(e\);[\s\S]*?crypto\.subtle\.importKey\(["]raw["],await deriveSecret\(e,"dm-message-encryption"\)/);
  assert.doesNotMatch(worker, /APP_CRYPTO_SECRET\s*\|\|\s*env\.BLOGGER_CLIENT_SECRET/);
  assert.doesNotMatch(worker, /env\.BLOGGER_CLIENT_SECRET\s*\|\|\s*env\.APP_CRYPTO_SECRET/);
  assert.doesNotMatch(config, /required\s*=\s*\[\s*"APP_CRYPTO_SECRET"\s*\]/);
  assert.match(deploy, /npx wrangler secret list/);
  assert.match(deploy, /APP_CRYPTO_SECRET is absent; crypto-dependent operations remain fail-closed/);
  assert.match(deploy, /APP_CRYPTO_SECRET: \$\{\{ secrets\.APP_CRYPTO_SECRET \}\}/);
  assert.match(deploy, /node --experimental-strip-types scripts\/prepare_worker_secrets\.mjs/);
  assert.match(deploy, /WORKER_SECRET_INVENTORY_JSON/);
  assert.match(deploy, /Existing target secrets are preserved/);
  assert.doesNotMatch(deploy, /Required Worker secret APP_CRYPTO_SECRET is missing/);
  assert.doesNotMatch(deploy, /wrangler secret put APP_CRYPTO_SECRET/);
});

test("Worker secret preparation stages only complete wake and D1 journal credentials", async () => {
  const base = ["BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET", "APP_CRYPTO_SECRET"];
  const source = {
    BLUESKI_ACTIONS_WEBHOOK_TOKEN: "fine-grained-test-token-with-enough-length",
    D1_JOURNAL_ENABLED: "true",
    D1_JOURNAL_URL: "https://ingest.blueski.top",
    D1_JOURNAL_HMAC_KEY: "test-only-d1-journal-key-with-32-bytes-minimum",
    D1_JOURNAL_ACCESS_CLIENT_ID: "test-access-client-id",
    D1_JOURNAL_ACCESS_CLIENT_SECRET: "test-access-client-secret"
  };
  const staged = await prepareWorkerSecrets(base, source);
  assert.equal(staged.BLUESKI_ACTIONS_WEBHOOK_TOKEN, source.BLUESKI_ACTIONS_WEBHOOK_TOKEN);
  for (const name of ["D1_JOURNAL_ENABLED", "D1_JOURNAL_URL", "D1_JOURNAL_HMAC_KEY",
    "D1_JOURNAL_ACCESS_CLIENT_ID", "D1_JOURNAL_ACCESS_CLIENT_SECRET"]) {
    assert.equal(staged[name], source[name]);
  }
  const existing = [...base, "BLUESKI_ACTIONS_WEBHOOK_TOKEN", "D1_JOURNAL_ENABLED",
    "D1_JOURNAL_URL", "D1_JOURNAL_HMAC_KEY", "D1_JOURNAL_ACCESS_CLIENT_ID",
    "D1_JOURNAL_ACCESS_CLIENT_SECRET"];
  assert.deepEqual(await prepareWorkerSecrets(existing, {
    ...source,
    BLUESKI_ACTIONS_WEBHOOK_TOKEN: "replacement-token-must-not-overwrite",
    D1_JOURNAL_HMAC_KEY: "replacement-d1-journal-key"
  }), {});
  await assert.rejects(() => prepareWorkerSecrets(base, {
    ...source,
    D1_JOURNAL_ACCESS_CLIENT_SECRET: ""
  }), /D1 journal source secret set is incomplete/);
  await assert.rejects(() => prepareWorkerSecrets(base, {
    ...source,
    BLUESKI_ACTIONS_WEBHOOK_TOKEN: "bad token with whitespace"
  }), /BLUESKI_ACTIONS_WEBHOOK_TOKEN/);
});
