import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createMediaDeviceIdentity } from "../src/media-key-envelope.ts";
import { isValidMediaDeviceId, normalizeMediaDevicePublicKey, fingerprintMediaDevicePublicKey } from "../worker/media-device-registry.ts";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("device registry accepts valid public P-256 keys and rejects private or malformed keys", async () => {
  const identity = await createMediaDeviceIdentity();
  assert.equal(isValidMediaDeviceId(identity.deviceId), true);
  assert.equal(isValidMediaDeviceId("tgd_short"), false);
  const normalized = await normalizeMediaDevicePublicKey(identity.publicKey);
  assert.ok(normalized);
  assert.equal("d" in normalized, false);
  assert.equal(await normalizeMediaDevicePublicKey({ ...identity.publicKey, d: "private-material" }), null);
  assert.equal(await normalizeMediaDevicePublicKey({ kty: "RSA", n: "x", e: "AQAB" }), null);
  assert.equal(await normalizeMediaDevicePublicKey({ ...identity.publicKey, x: "bad" }), null);
  assert.equal(await normalizeMediaDevicePublicKey({ ...identity.publicKey, x: "A".repeat(43) }), null);
});

test("device public-key fingerprints are stable and key-specific", async () => {
  const first = await createMediaDeviceIdentity();
  const second = await createMediaDeviceIdentity();
  const a = await normalizeMediaDevicePublicKey(first.publicKey);
  const b = await normalizeMediaDevicePublicKey(second.publicKey);
  assert.ok(a && b);
  assert.equal(await fingerprintMediaDevicePublicKey(a), await fingerprintMediaDevicePublicKey(a));
  assert.notEqual(await fingerprintMediaDevicePublicKey(a), await fingerprintMediaDevicePublicKey(b));
});

