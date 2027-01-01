import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const { createVapidToken, isSupportedPushEndpoint, sendWebPush, validateVapidKeyPair } = await import("../worker/webpush.ts");

test("public VAPID configuration endpoint returns only the public key and fails closed when incomplete", async () => {
  const source = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  const start = source.indexOf('if(p==="/api/push/public-key"&&r.method==="GET")');
  const end = source.indexOf('if(p==="/api/push/subscriptions"', start);
  assert.ok(start >= 0 && end > start, "Worker must expose the public VAPID configuration GET route");
  const route = source.slice(start, end);
  assert.ok(route.includes("e.VAPID_PUBLIC_KEY"));
  assert.ok(route.includes("e.VAPID_PRIVATE_KEY"));
  assert.ok(route.includes("e.VAPID_SUBJECT"));
  assert.ok(route.includes("await validateVapidKeyPair(e.VAPID_PUBLIC_KEY,e.VAPID_PRIVATE_KEY,e.VAPID_SUBJECT)"));
  assert.ok(route.includes("configured:true"));
  assert.ok(route.includes("configured:false"));
  assert.ok(route.includes("publicKey:null"));
  assert.ok(!route.includes("privateKey"));
});

const b64url = (bytes) => Buffer.from(bytes).toString("base64url");
const decode = (part) => Buffer.from(part, "base64url");

test("VAPID JWT is ES256 signed for the push-service origin", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const publicKey = b64url(publicBytes), endpoint = "https://fcm.googleapis.com/fcm/send/test-subscription";
  const token = await createVapidToken(endpoint, publicKey, privateJwk.d, "mailto:security@testagram.site");
  const [header, payload, signature] = token.split(".");
  assert.deepEqual(JSON.parse(decode(header)), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(decode(payload));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:security@testagram.site");
  assert.ok(claims.exp > Math.floor(Date.now() / 1000));
  assert.equal(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, decode(signature), new TextEncoder().encode(header + "." + payload)), true);
});

test("push endpoint validation rejects arbitrary HTTPS hosts and URL credentials", () => {
  assert.equal(isSupportedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(isSupportedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  assert.equal(isSupportedPushEndpoint("https://attacker.example/collect"), false);
  assert.equal(isSupportedPushEndpoint("https://user:pass@fcm.googleapis.com/path"), false);
  assert.equal(isSupportedPushEndpoint("http://fcm.googleapis.com/path"), false);
});

test("sender uses VAPID authorization and sends no private payload", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey), publicKey = b64url(publicBytes);
  let captured; const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { captured = { url: String(url), init }; return new Response(null, { status: 201 }); };
  try {
    assert.equal(await sendWebPush("https://fcm.googleapis.com/fcm/send/device", publicKey, privateJwk.d, "mailto:security@testagram.site"), 201);
    assert.equal(captured.url, "https://fcm.googleapis.com/fcm/send/device");
    assert.equal(captured.init.method, "POST");
    assert.equal(captured.init.body, undefined);
    assert.match(captured.init.headers.authorization, /^vapid t=.+, k=/);
    assert.equal(captured.init.headers.ttl, "86400");
  } finally { globalThis.fetch = originalFetch; }
});


test("VAPID key-pair validation rejects a mismatched public/private pair", async () => {
  const a = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const b = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", a.publicKey));
  const privateJwk = await crypto.subtle.exportKey("jwk", b.privateKey);
  await assert.rejects(() => validateVapidKeyPair(b64url(publicBytes), privateJwk.d, "mailto:security@testagram.site"), /Invalid or mismatched VAPID key pair/);
});

test("sender refuses untrusted endpoints before network access", async () => {
  await assert.rejects(() => sendWebPush("https://attacker.example/collect", "A".repeat(87), "B".repeat(43), "mailto:security@testagram.site"), /Unsupported Web Push endpoint host/);
});
