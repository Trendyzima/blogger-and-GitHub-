import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  createEncryptedMediaStream,
  decryptMediaStream,
  TESTAGRAM_MEDIA_MIME,
} from "../src/media-encryption.ts";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

async function collect(stream) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return output;
}

function streamFrom(bytes, split = 8191) {
  return new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += split) {
        controller.enqueue(bytes.subarray(offset, Math.min(bytes.length, offset + split)));
      }
      controller.close();
    },
  });
}

test("encrypted media is ciphertext-only and round-trips across arbitrary stream boundaries", async () => {
  const original = new Uint8Array(700 * 1024 + 19);
  for (let i = 0; i < original.length; i++) original[i] = (i * 13) % 251;
  const file = new Blob([original], { type: "video/mp4" });
  const encrypted = await createEncryptedMediaStream(file, { chunkSize: 64 * 1024 });
  const ciphertext = await collect(encrypted.stream);
  assert.equal(ciphertext.byteLength, encrypted.metadata.ciphertextBytes);
  assert.equal(encrypted.metadata.plaintextBytes, original.byteLength);
  assert.equal(TESTAGRAM_MEDIA_MIME, "application/vnd.testagram.encrypted-media");
  assert.notDeepEqual(ciphertext.subarray(0, 64), original.subarray(0, 64));
  assert.equal(Buffer.from(ciphertext).includes(Buffer.from(original)), false);
  const decrypted = await decryptMediaStream(streamFrom(ciphertext), encrypted.key);
  assert.equal(decrypted.metadata.mimeType, "video/mp4");
  assert.equal(decrypted.metadata.assetId, encrypted.metadata.assetId);
  assert.deepEqual(await collect(decrypted.stream), original);
});

test("each encryption uses a fresh key, asset ID and nonce prefix", async () => {
  const file = new Blob(["same bytes"], { type: "image/png" });
  const first = await createEncryptedMediaStream(file);
  const second = await createEncryptedMediaStream(file);
  assert.notEqual(first.metadata.assetId, second.metadata.assetId);
  assert.notDeepEqual(await collect(first.stream), await collect(second.stream));
});

test("authentication rejects tampered ciphertext and a wrong key", async () => {
  const encrypted = await createEncryptedMediaStream(new Blob([new Uint8Array(100000)], { type: "image/png" }), { chunkSize: 64 * 1024 });
  const bytes = await collect(encrypted.stream);
  const tampered = bytes.slice();
  tampered[tampered.length - 1] ^= 1;
  const tamperedResult = await decryptMediaStream(streamFrom(tampered), encrypted.key);
  await assert.rejects(() => collect(tamperedResult.stream));
  const wrong = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["decrypt"]);
  const wrongResult = await decryptMediaStream(streamFrom(bytes), wrong);
  await assert.rejects(() => collect(wrongResult.stream));
});

test("truncated and trailing data are rejected", async () => {
  const encrypted = await createEncryptedMediaStream(new Blob([new Uint8Array(90000)], { type: "image/jpeg" }), { chunkSize: 64 * 1024 });
  const bytes = await collect(encrypted.stream);
  const truncated = bytes.slice(0, bytes.length - 1);
  const truncatedResult = await decryptMediaStream(streamFrom(truncated), encrypted.key);
  await assert.rejects(() => collect(truncatedResult.stream), /truncated/);
  const trailing = new Uint8Array(bytes.length + 1);
  trailing.set(bytes); trailing[trailing.length - 1] = 7;
  const trailingResult = await decryptMediaStream(streamFrom(trailing), encrypted.key);
  await assert.rejects(() => collect(trailingResult.stream), /trailing/);
});

test("encryption reads the source in bounded slices and validates limits", async () => {
  const source = new Blob([new Uint8Array(1024 * 1024 + 3)], { type: "image/webp" });
  const lengths = [];
  const measured = {
    size: source.size,
    type: source.type,
    slice(start, end) {
      lengths.push(end - start);
      return source.slice(start, end);
    },
  };
  const encrypted = await createEncryptedMediaStream(measured, { chunkSize: 64 * 1024 });
  await collect(encrypted.stream);
  assert.ok(lengths.length > 1);
  assert.ok(Math.max(...lengths) <= 64 * 1024);
  await assert.rejects(() => createEncryptedMediaStream(new Blob([])), /between 1 byte/);
  await assert.rejects(() => createEncryptedMediaStream(source, { chunkSize: 1024 }), /64 KiB/);
});

