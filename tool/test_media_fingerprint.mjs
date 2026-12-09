import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { fingerprintMediaFile } from "../src/media-fingerprint.ts";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("fingerprint is deterministic for identical media", async () => {
  const bytes = new Uint8Array(2 * 1024 * 1024 + 17);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) % 251;
  const first = await fingerprintMediaFile(new Blob([bytes]));
  const second = await fingerprintMediaFile(new Blob([bytes]));
  assert.equal(first, second);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
});

test("fingerprint changes when any media byte changes", async () => {
  const original = new Uint8Array(1024 * 1024 + 5);
  const changed = original.slice();
  changed[changed.length - 1] = 1;
  assert.notEqual(
    await fingerprintMediaFile(new Blob([original])),
    await fingerprintMediaFile(new Blob([changed])),
  );
});

test("fingerprint changes when the chunking manifest version or chunk size changes", async () => {
  const file = new Blob([new Uint8Array(256 * 1024)]);
  assert.notEqual(
    await fingerprintMediaFile(file, 64 * 1024),
    await fingerprintMediaFile(file, 128 * 1024),
  );
});

test("rejects empty files and unsafe chunk sizes", async () => {
  await assert.rejects(() => fingerprintMediaFile(new Blob([])), /empty/);
  await assert.rejects(() => fingerprintMediaFile(new Blob(["x"]), 1024), /chunk size/);
});
