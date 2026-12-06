import test from "node:test";
import assert from "node:assert/strict";
import { readBoundedRequestBody } from "../worker/federation.ts";

test("bounded request reader accepts bodies within the exact byte limit", async () => {
  const body = new Uint8Array([1, 2, 3, 4]);
  const request = new Request("https://testagram.site/inbox", { method: "POST", body });
  assert.deepEqual(await readBoundedRequestBody(request, 4), body);
});

test("bounded request reader cancels chunked bodies as soon as they exceed the limit", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2, 3]));
      controller.enqueue(new Uint8Array([4, 5, 6]));
      controller.enqueue(new Uint8Array([7, 8, 9]));
    },
    cancel() { cancelled = true; }
  });
  const request = { headers: new Headers(), body: stream };
  await assert.rejects(() => readBoundedRequestBody(request, 5), /too large/);
  assert.equal(cancelled, true);
});

test("bounded request reader rejects oversized declared bodies before reading", async () => {
  let cancelled = false;
  const stream = new ReadableStream({ cancel() { cancelled = true; } });
  const request = { headers: new Headers({ "content-length": "999999" }), body: stream };
  await assert.rejects(() => readBoundedRequestBody(request, 10), /too large/);
  assert.equal(cancelled, true);
});

test("bounded request reader rejects malformed or mismatched Content-Length", async () => {
  const invalid = { headers: new Headers({ "content-length": "-1" }), body: new ReadableStream() };
  await assert.rejects(() => readBoundedRequestBody(invalid, 10), /Content-Length/);
  const mismatch = { headers: new Headers({ "content-length": "2" }), body: new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); }
  }) };
  await assert.rejects(() => readBoundedRequestBody(mismatch, 10), /does not match/);
});
