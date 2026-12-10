import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createEncryptedMediaStream, decryptMediaStream } from "../src/media-encryption.ts";
import { createMediaDeviceIdentity, createMediaKeyEnvelope, unwrapMediaKeyEnvelope } from "../src/media-key-envelope.ts";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

async function collect(stream) {
  const reader = stream.getReader(), chunks = [];
  while (true) { const part = await reader.read(); if (part.done) break; chunks.push(part.value); }
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
}

test("content keys can be wrapped to one registered device and unwrapped only by that device", async () => {
  const owner = await createMediaDeviceIdentity();
  const recipient = await createMediaDeviceIdentity();
  const outsider = await createMediaDeviceIdentity();
  assert.equal(owner.privateKey.extractable, false);
  assert.equal(recipient.privateKey.extractable, false);
  const encrypted = await createEncryptedMediaStream(new Blob(["private photo bytes"], { type: "image/jpeg" }), { chunkSize: 64 * 1024 });
  const envelope = await createMediaKeyEnvelope(encrypted.key, recipient, encrypted.metadata.assetId);
  assert.equal(envelope.recipientDeviceId, recipient.deviceId);
  assert.equal("d" in envelope.ephemeralPublicKey, false);
  const unwrapped = await unwrapMediaKeyEnvelope(envelope, recipient);
  const ciphertext = await collect(encrypted.stream);
  const decrypted = await decryptMediaStream(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(ciphertext)); controller.close(); },
  }), unwrapped);
  assert.equal(Buffer.from(await collect(decrypted.stream)).toString(), "private photo bytes");
  await assert.rejects(() => unwrapMediaKeyEnvelope(envelope, outsider), /not addressed/);
  await assert.rejects(() => unwrapMediaKeyEnvelope(envelope, { ...recipient, privateKey: owner.privateKey }));
});

test("tampered key envelope metadata cannot be re-targeted to another device or asset", async () => {
  const device = await createMediaDeviceIdentity();
  const encrypted = await createEncryptedMediaStream(new Blob(["x"], { type: "image/png" }));
  const envelope = await createMediaKeyEnvelope(encrypted.key, device, encrypted.metadata.assetId);
  await assert.rejects(() => unwrapMediaKeyEnvelope({ ...envelope, assetId: "0".repeat(32) }, device));
  await assert.rejects(() => unwrapMediaKeyEnvelope({ ...envelope, recipientDeviceId: "tgd_" + "A".repeat(24) }, device), /not addressed/);
  await assert.rejects(() => unwrapMediaKeyEnvelope({ ...envelope, wrappedKey: "AA" }, device), /invalid cryptographic lengths/);
});

