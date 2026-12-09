import test from "node:test";
import assert from "node:assert/strict";
import { peekUploadBody, createBloggerMultipartStream } from "../worker/media-upload-stream.ts";

function streamOf(chunks) {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(Uint8Array.from(chunk));
      controller.close();
    },
  });
}

async function collect(stream) {
  const reader = stream.getReader();
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return Uint8Array.from(chunks.flatMap(chunk => Array.from(chunk)));
}

test("peeks only a bounded signature prefix and preserves the remaining bytes", async () => {
  const file = Uint8Array.from({ length: 4096 }, (_, index) => index % 251);
  const peeked = await peekUploadBody(streamOf([file]), 64);
  assert.equal(peeked.prefix.byteLength, 64);
  assert.equal(peeked.pending.byteLength, file.byteLength - 64);
  const head = new TextEncoder().encode("HEAD");
  const tail = new TextEncoder().encode("TAIL");
  const result = await collect(createBloggerMultipartStream(head, peeked, tail, file.byteLength));
  assert.deepEqual(result.slice(0, head.length), head);
  assert.deepEqual(result.slice(head.length, head.length + file.length), file);
  assert.deepEqual(result.slice(-tail.length), tail);
  assert.equal(result.byteLength, head.length + file.length + tail.length);
});

test("streams files split across chunks without assembling the whole file", async () => {
  const file = Uint8Array.from({ length: 1000 }, (_, index) => (index * 17) % 256);
  const chunks = [file.slice(0, 13), file.slice(13, 64), file.slice(64, 310), file.slice(310)];
  const peeked = await peekUploadBody(streamOf(chunks), 64);
  assert.equal(peeked.prefix.byteLength, 64);
  assert.equal(peeked.pending, null);
  const result = await collect(createBloggerMultipartStream(new Uint8Array([1]), peeked, new Uint8Array([2]), file.length));
  assert.deepEqual(result.slice(1, 1 + file.length), file);
});

test("rejects a truncated incoming file instead of sending an incomplete Blogger multipart request", async () => {
  const peeked = await peekUploadBody(streamOf([new Uint8Array(40)]), 64);
  await assert.rejects(
    collect(createBloggerMultipartStream(new Uint8Array([1]), peeked, new Uint8Array([2]), 41)),
    /ended before its declared byte count/,
  );
});

test("rejects an oversized incoming file while streaming", async () => {
  const peeked = await peekUploadBody(streamOf([new Uint8Array(100)]), 64);
  await assert.rejects(
    collect(createBloggerMultipartStream(new Uint8Array([1]), peeked, new Uint8Array([2]), 80)),
    /exceeded its declared byte count/,
  );
});

test("accepts a short valid media file smaller than the signature prefix", async () => {
  const file = Uint8Array.from([1, 2, 3, 4, 5]);
  const peeked = await peekUploadBody(streamOf([file]), 64);
  assert.equal(peeked.prefix.byteLength, 5);
  const result = await collect(createBloggerMultipartStream(new Uint8Array([9]), peeked, new Uint8Array([8]), 5));
  assert.deepEqual(result, Uint8Array.from([9, 1, 2, 3, 4, 5, 8]));
});
