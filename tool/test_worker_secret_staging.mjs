import assert from "node:assert/strict";
import { createECDH } from "node:crypto";
import { prepareWorkerSecrets } from "../scripts/prepare_worker_secrets.mjs";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey(undefined, "uncompressed").toString("base64url");
const privateKey = ecdh.getPrivateKey().toString("base64url");
const source = {
  BLOGGER_CLIENT_ID: "123456789012-testclient.apps.googleusercontent.com",
  BLOGGER_CLIENT_SECRET: "synthetic-google-client-secret",
  APP_CRYPTO_SECRET: "x".repeat(64),
  GEMINI_API_KEY: "synthetic-gemini-key",
  TESTAGRAM_VAPID_PUBLIC_KEY: publicKey,
  TESTAGRAM_VAPID_PRIVATE_KEY: privateKey,
};

const complete = await prepareWorkerSecrets([], { ...source, BLOGGER_BLOG_ID: "12345678901234567890" });
assert.equal(complete.BLOGGER_BLOG_ID, "12345678901234567890");
assert.deepEqual(Object.keys(complete).sort(), [
  "APP_CRYPTO_SECRET", "BLOGGER_BLOG_ID", "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET",
  "GEMINI_API_KEY", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY",
].sort());
assert.equal(complete.VAPID_PUBLIC_KEY, publicKey);
assert.equal(complete.VAPID_PRIVATE_KEY, privateKey);

const alreadyConfigured = await prepareWorkerSecrets([
  "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET", "APP_CRYPTO_SECRET", "BLOGGER_BLOG_ID",
  "GEMINI_API_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY",
], {});
assert.deepEqual(alreadyConfigured, {});

await assert.rejects(
  () => prepareWorkerSecrets([], { ...source, BLOGGER_BLOG_ID: "not-a-blog-id" }),
  /5-30 digit Blogger ID/
);

const partialWarnings = [];
const partialPair = await prepareWorkerSecrets(["VAPID_PUBLIC_KEY"], source, undefined, partialWarnings);
assert.equal("VAPID_PUBLIC_KEY" in partialPair, false);
assert.equal("VAPID_PRIVATE_KEY" in partialPair, false);
assert.match(partialWarnings[0], /only one VAPID binding/);

const mismatched = { ...source, TESTAGRAM_VAPID_PUBLIC_KEY: createECDH("prime256v1").generateKeys().toString("base64url") };
const mismatchWarnings = [];
const mismatchedSecrets = await prepareWorkerSecrets([], mismatched, undefined, mismatchWarnings);
assert.equal("VAPID_PUBLIC_KEY" in mismatchedSecrets, false);
assert.equal("VAPID_PRIVATE_KEY" in mismatchedSecrets, false);
assert.match(mismatchWarnings[0], /public and private keys do not match/);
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

console.log("PASS: atomic secret staging, preservation, OAuth pairing, VAPID fail-closed behavior and optional-push independence.");
