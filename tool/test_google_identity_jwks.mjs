import test from "node:test";
import assert from "node:assert/strict";
import { verifyGoogleIdToken } from "../worker/google-identity.ts";

const encoder = new TextEncoder();
const base64url = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const encodeJson = (value) => base64url(encoder.encode(JSON.stringify(value)));
const keyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"],
);
const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
publicJwk.kid = "test-google-signing-key";
publicJwk.use = "sig";
publicJwk.alg = "RS256";
const now = Math.floor(Date.now() / 1000);
const claims = {
  iss: "https://accounts.google.com",
  aud: "testagram-client-id",
  sub: "google-sub-123",
  email: "creator@example.com",
  email_verified: true,
  iat: now,
  exp: now + 300,
};
async function signedToken(payload = claims) {
  const header = encodeJson({ alg: "RS256", kid: publicJwk.kid, typ: "JWT" });
  const body = encodeJson(payload);
  const input = header + "." + body;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, encoder.encode(input));
  return input + "." + base64url(new Uint8Array(signature));
}
const fetchKeys = async () => new Response(JSON.stringify({ keys: [publicJwk] }), {
  status: 200,
  headers: { "content-type": "application/json", "cache-control": "public, max-age=300" },
});

test("valid Google ID tokens are signature-verified and return the normalized verified email", async () => {
  const identity = await verifyGoogleIdToken(await signedToken(), "testagram-client-id", fetchKeys, now);
  assert.equal(identity.sub, "google-sub-123");
  assert.equal(identity.email, "creator@example.com");
  assert.equal(identity.email_verified, true);
});

test("tokens for another OAuth client are rejected", async () => {
  await assert.rejects(verifyGoogleIdToken(await signedToken({ ...claims, aud: "other-client" }), "testagram-client-id", fetchKeys, now));
});

test("expired and unverified-email tokens are rejected", async () => {
  await assert.rejects(verifyGoogleIdToken(await signedToken({ ...claims, exp: now - 1 }), "testagram-client-id", fetchKeys, now));
  await assert.rejects(verifyGoogleIdToken(await signedToken({ ...claims, email_verified: false }), "testagram-client-id", fetchKeys, now));
});

test("tampered ID token payloads are rejected by signature verification", async () => {
  const token = await signedToken();
  const parts = token.split(".");
  const changedPayload = encodeJson({ ...claims, email: "attacker@example.com" });
  await assert.rejects(verifyGoogleIdToken(parts[0] + "." + changedPayload + "." + parts[2], "testagram-client-id", fetchKeys, now));
});
