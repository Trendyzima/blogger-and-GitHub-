import assert from "node:assert/strict";
import { createECDH } from "node:crypto";
import { normalizePlatformBloggerBlogId, prepareWorkerSecrets } from "../scripts/prepare_worker_secrets.mjs";
import { buildPlatformBloggerBindingPatch, patchStalePlatformBloggerBinding } from "../scripts/patch_worker_platform_blogger_id.mjs";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey(undefined, "uncompressed").toString("base64url");
const privateKey = ecdh.getPrivateKey().toString("base64url");
const source = {
  BLOGGER_CLIENT_ID: "123456789012-testclient.apps.googleusercontent.com",
  BLOGGER_CLIENT_SECRET: "synthetic-google-client-secret",
  APP_CRYPTO_SECRET: "x".repeat(64),
  BLUESKI_ACTIONS_WEBHOOK_TOKEN: "synthetic-wake-dispatch-token-123456789",
  GEMINI_API_KEY: "synthetic-gemini-key",
  TESTAGRAM_VAPID_PUBLIC_KEY: publicKey,
  TESTAGRAM_VAPID_PRIVATE_KEY: privateKey,
};

const complete = await prepareWorkerSecrets([], source);
assert.equal(normalizePlatformBloggerBlogId('  "12345678901234567890"  '), "12345678901234567890");
assert.deepEqual(Object.keys(complete).sort(), [
  "APP_CRYPTO_SECRET", "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET",
  "BLUESKI_ACTIONS_WEBHOOK_TOKEN", "GEMINI_API_KEY", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY",
].sort());
assert.equal(complete.VAPID_PUBLIC_KEY, publicKey);
assert.equal(complete.VAPID_PRIVATE_KEY, privateKey);

const alreadyConfigured = await prepareWorkerSecrets([
  "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET", "APP_CRYPTO_SECRET",
  "GEMINI_API_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY",
], {});
assert.deepEqual(alreadyConfigured, {});

assert.throws(() => normalizePlatformBloggerBlogId("not-a-blog-id"), /5-30 digit Blogger ID/);

const partialWarnings = [];
const partialPair = await prepareWorkerSecrets(["VAPID_PUBLIC_KEY"], source, undefined, partialWarnings);
assert.equal("VAPID_PUBLIC_KEY" in partialPair, false);
assert.equal("VAPID_PRIVATE_KEY" in partialPair, false);
assert.ok(partialWarnings.some((warning) => /only one VAPID binding/.test(warning)));

const mismatched = { ...source, TESTAGRAM_VAPID_PUBLIC_KEY: createECDH("prime256v1").generateKeys().toString("base64url") };
const mismatchWarnings = [];
const mismatchedSecrets = await prepareWorkerSecrets([], mismatched, undefined, mismatchWarnings);
assert.equal("VAPID_PUBLIC_KEY" in mismatchedSecrets, false);
assert.equal("VAPID_PRIVATE_KEY" in mismatchedSecrets, false);
assert.ok(mismatchWarnings.some((warning) => /public and private keys do not match/.test(warning)));
assert.equal("GEMINI_API_KEY" in mismatchedSecrets, true);

await assert.rejects(
  () => prepareWorkerSecrets(["BLOGGER_CLIENT_ID"], { ...source, BLOGGER_CLIENT_SECRET: "" }),
  /Google OAuth credential pair/,
);

const optionalPushOff = await prepareWorkerSecrets([], {
  ...source, TESTAGRAM_VAPID_PUBLIC_KEY: "", TESTAGRAM_VAPID_PRIVATE_KEY: "",
});
assert.equal("VAPID_PUBLIC_KEY" in optionalPushOff, false);
assert.equal("VAPID_PRIVATE_KEY" in optionalPushOff, false);

const workerSettings = {
  success: true,
  result: { bindings: [
    { name: "BLOGGER_BLOG_ID", type: "plain_text", text: "" },
    { name: "APP_ORIGIN", type: "plain_text", text: "https://blueski.top", optional_note: null },
    { name: "APP_CRYPTO_SECRET", type: "secret_text" },
  ] },
};
const bindingPatch = buildPlatformBloggerBindingPatch(workerSettings);
assert.equal(bindingPatch.changed, true);
assert.equal(bindingPatch.removed, 1);
assert.deepEqual(bindingPatch.bindings.map((binding) => binding.name), ["APP_ORIGIN", "APP_CRYPTO_SECRET"]);
assert.deepEqual(bindingPatch.bindings[1], { name: "APP_CRYPTO_SECRET", type: "inherit", version_id: "latest" });
const preservedSettings = buildPlatformBloggerBindingPatch({
  success: true, result: { bindings: [{ name: "APP_CRYPTO_SECRET", type: "secret_text" }] },
});
assert.equal(preservedSettings.changed, false);
let patchRequest;
const patchResult = await patchStalePlatformBloggerBinding({
  settings: workerSettings,
  accountId: "a".repeat(32),
  service: "blogger-and-github",
  apiToken: "synthetic-cloudflare-token",
  fetcher: async (url, init) => {
    patchRequest = { url, init };
    return { ok: true, json: async () => ({ success: true }) };
  },
});
assert.equal(patchResult.changed, true);
assert.equal(patchRequest.init.method, "PATCH");
assert.ok(patchRequest.init.body instanceof FormData);
const submittedSettings = JSON.parse(patchRequest.init.body.get("settings"));
assert.deepEqual(submittedSettings.bindings.map((binding) => binding.name), ["APP_ORIGIN", "APP_CRYPTO_SECRET"]);
assert.deepEqual(submittedSettings.bindings[1], { name: "APP_CRYPTO_SECRET", type: "inherit", version_id: "latest" });
assert.equal(patchRequest.init.body.has("settings[bindings][][name]"), false);
assert.match(patchRequest.url, /workers\/scripts\/blogger-and-github\/settings$/);

console.log("PASS: atomic secret staging, platform Blogger ID normalization, binding-preserving settings PATCH, OAuth pairing and fail-closed optional integrations.");
