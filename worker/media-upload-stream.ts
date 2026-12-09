export type UploadBodyReader = ReadableStreamDefaultReader<Uint8Array>;

export interface PeekedUploadBody {
  prefix: Uint8Array;
  pending: Uint8Array | null;
  reader: UploadBodyReader;
}

/**
 * Read only enough of the incoming request to validate the media signature.
 * Any bytes beyond the prefix remain as a single pending stream chunk; the
 * complete file is never accumulated in memory.
 */
export async function peekUploadBody(
  body: ReadableStream<Uint8Array>,
  prefixLength = 64,
): Promise<PeekedUploadBody> {
  if (!Number.isInteger(prefixLength) || prefixLength < 1 || prefixLength > 4096) {
    throw new RangeError("Invalid media signature prefix length");
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let pending: Uint8Array | null = null;
  while (length < prefixLength) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value?.byteLength) continue;
    const needed = prefixLength - length;
    if (value.byteLength <= needed) {
      chunks.push(value);
      length += value.byteLength;
    } else {
      chunks.push(value.subarray(0, needed));
      pending = value.subarray(needed);
      length += needed;
      break;
    }
  }
  const prefix = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    prefix.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { prefix, pending, reader };
}

/**
 * Wrap the browser's raw file stream as Blogger's multipart/related request.
 * Only the small JSON envelope, signature prefix and one upstream stream chunk
 * are held at a time. The byte count is enforced while the upstream consumes it.
 */
export function createBloggerMultipartStream(
  head: Uint8Array,
  peeked: PeekedUploadBody,
  tail: Uint8Array,
  expectedFileBytes: number,
): ReadableStream<Uint8Array> {
  if (!Number.isSafeInteger(expectedFileBytes) || expectedFileBytes < 1) {
    throw new RangeError("Invalid expected media byte count");
  }
  let state = 0;
  let received = peeked.prefix.byteLength;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (state === 5) {
          controller.close();
          return;
        }
        if (state === 0) {
          state = 1;
          controller.enqueue(head);
          return;
        }
        if (state === 1) {
          state = 2;
          if (peeked.prefix.byteLength) controller.enqueue(peeked.prefix);
          return;
        }
        if (state === 2 && peeked.pending) {
          const chunk = peeked.pending;
          peeked.pending = null;
          received += chunk.byteLength;
          if (received > expectedFileBytes) throw new RangeError("Media upload exceeded its declared byte count");
          state = 3;
          controller.enqueue(chunk);
          return;
        }
        state = 3;
        const { done, value } = await peeked.reader.read();
        if (!done) {
          if (!value?.byteLength) return;
          received += value.byteLength;
          if (received > expectedFileBytes) throw new RangeError("Media upload exceeded its declared byte count");
          controller.enqueue(value);
          return;
        }
        if (received !== expectedFileBytes) throw new RangeError("Media upload ended before its declared byte count");
        state = 4;
        controller.enqueue(tail);
        state = 5;
      } catch (error) {
        controller.error(error);
        await peeked.reader.cancel(error).catch(() => undefined);
      }
    },
    async cancel(reason) {
      await peeked.reader.cancel(reason).catch(() => undefined);
    },
  });
}
