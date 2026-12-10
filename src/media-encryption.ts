/**
 * Testagram encrypted media wire format v1.
 *
 * Each bounded plaintext chunk is independently AES-256-GCM authenticated.
 * The header is public metadata; the content key never enters the stream.
 * This module deliberately does not implement device key distribution.
 */
export const TESTAGRAM_MEDIA_MIME = "application/vnd.testagram.encrypted-media";
export const TESTAGRAM_MEDIA_VERSION = 1;
export const DEFAULT_MEDIA_CHUNK_SIZE = 256 * 1024;
const FIXED_HEADER_BYTES = 50;
const GCM_TAG_BYTES = 16;
const MAGIC = new Uint8Array([0x54, 0x47, 0x4d, 0x45]); // TGME

export type EncryptedMediaMetadata = {
  version: number;
  assetId: string;
  mimeType: string;
  plaintextBytes: number;
  ciphertextBytes: number;
  chunkSize: number;
  chunkCount: number;
};

export type EncryptedMediaSource = {
  stream: ReadableStream<Uint8Array>;
  key: CryptoKey;
  metadata: EncryptedMediaMetadata;
};

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer as ArrayBuffer;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}

function makeNonce(prefix: Uint8Array, index: number): Uint8Array {
  const nonce = new Uint8Array(12);
  nonce.set(prefix, 0);
  new DataView(nonce.buffer).setUint32(8, index, false);
  return nonce;
}

function makeHeader(file: Blob & { type?: string }, assetId: Uint8Array, noncePrefix: Uint8Array, chunkSize: number, chunkCount: number): Uint8Array {
  const mime = new TextEncoder().encode((file.type || "application/octet-stream").toLowerCase().slice(0, 100));
  if (mime.byteLength < 1 || mime.byteLength > 100) throw new TypeError("Invalid media MIME type");
  const header = new Uint8Array(FIXED_HEADER_BYTES + mime.byteLength);
  header.set(MAGIC, 0);
  header[4] = TESTAGRAM_MEDIA_VERSION;
  header[5] = 1; // AES-256-GCM
  const view = new DataView(header.buffer);
  view.setUint16(6, header.byteLength, false);
  view.setUint32(8, chunkSize, false);
  view.setBigUint64(12, BigInt(file.size), false);
  view.setUint32(20, chunkCount, false);
  header.set(noncePrefix, 24);
  header.set(assetId, 32);
  view.setUint16(48, mime.byteLength, false);
  header.set(mime, FIXED_HEADER_BYTES);
  return header;
}

export async function createEncryptedMediaStream(
  file: Blob & { type?: string },
  options: { chunkSize?: number; onProgress?: (sentPlaintextBytes: number, totalPlaintextBytes: number) => void } = {},
): Promise<EncryptedMediaSource> {
  const chunkSize = options.chunkSize ?? DEFAULT_MEDIA_CHUNK_SIZE;
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > 50 * 1024 * 1024) {
    throw new RangeError("Media must be between 1 byte and 50 MB");
  }
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 64 * 1024 || chunkSize > 1024 * 1024) {
    throw new RangeError("Encrypted media chunks must be between 64 KiB and 1 MiB");
  }
  const chunkCount = Math.ceil(file.size / chunkSize);
  if (chunkCount > 0xffffffff) throw new RangeError("Too many encrypted media chunks");
  const assetIdBytes = crypto.getRandomValues(new Uint8Array(16));
  const noncePrefix = crypto.getRandomValues(new Uint8Array(8));
  const header = makeHeader(file, assetIdBytes, noncePrefix, chunkSize, chunkCount);
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  let offset = 0;
  let index = 0;
  let headerSent = false;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!headerSent) {
          headerSent = true;
          controller.enqueue(header);
          return;
        }
        if (offset >= file.size) {
          controller.close();
          return;
        }
        const end = Math.min(file.size, offset + chunkSize);
        const plaintext = new Uint8Array(await file.slice(offset, end).arrayBuffer());
        const aad = new Uint8Array(header.byteLength + 4);
        aad.set(header);
        new DataView(aad.buffer).setUint32(header.byteLength, index, false);
        const encrypted = await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: asArrayBuffer(makeNonce(noncePrefix, index)), additionalData: asArrayBuffer(aad), tagLength: 128 },
          key,
          asArrayBuffer(plaintext),
        );
        controller.enqueue(new Uint8Array(encrypted));
        offset = end;
        index++;
        options.onProgress?.(offset, file.size);
      } catch (error) {
        controller.error(error);
      }
    },
  });
  return {
    stream,
    key,
    metadata: {
      version: TESTAGRAM_MEDIA_VERSION,
      assetId: toHex(assetIdBytes),
      mimeType: (file.type || "application/octet-stream").toLowerCase().slice(0, 100),
      plaintextBytes: file.size,
      ciphertextBytes: file.size + chunkCount * GCM_TAG_BYTES + header.byteLength,
      chunkSize,
      chunkCount,
    },
  };
}

class BoundedByteReader {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private pending = new Uint8Array();
  private ended = false;
  constructor(stream: ReadableStream<Uint8Array>) { this.reader = stream.getReader(); }

  async readExact(length: number): Promise<Uint8Array> {
    if (!Number.isSafeInteger(length) || length < 0 || length > 1024 * 1024 + GCM_TAG_BYTES) {
      throw new RangeError("Invalid encrypted media record length");
    }
    const output = new Uint8Array(length);
    let written = 0;
    while (written < length) {
      if (this.pending.byteLength) {
        const take = Math.min(length - written, this.pending.byteLength);
        output.set(this.pending.subarray(0, take), written);
        this.pending = this.pending.subarray(take);
        written += take;
        continue;
      }
      if (this.ended) throw new Error("Encrypted media is truncated");
      const next = await this.reader.read();
      if (next.done) { this.ended = true; throw new Error("Encrypted media is truncated"); }
      if (!next.value?.byteLength) continue;
      this.pending = Uint8Array.from(next.value);
    }
    return output;
  }

  async assertEnd(): Promise<void> {
    if (this.pending.byteLength) throw new Error("Encrypted media contains trailing bytes");
    while (!this.ended) {
      const next = await this.reader.read();
      if (next.done) { this.ended = true; break; }
      if (next.value?.byteLength) throw new Error("Encrypted media contains trailing bytes");
    }
  }

  async cancel(reason?: unknown): Promise<void> { await this.reader.cancel(reason).catch(() => undefined); }
}

export async function decryptMediaStream(
  source: ReadableStream<Uint8Array>,
  key: CryptoKey,
  limits: { maxPlaintextBytes?: number } = {},
): Promise<{ stream: ReadableStream<Uint8Array>; metadata: EncryptedMediaMetadata }> {
  const input = new BoundedByteReader(source);
  try {
    const fixed = await input.readExact(FIXED_HEADER_BYTES);
    if (!MAGIC.every((byte, index) => fixed[index] === byte)) throw new TypeError("Not a Testagram encrypted media file");
    const view = new DataView(fixed.buffer, fixed.byteOffset, fixed.byteLength);
    const version = fixed[4], algorithm = fixed[5], headerLength = view.getUint16(6, false);
    const chunkSize = view.getUint32(8, false), plaintextBig = view.getBigUint64(12, false);
    const chunkCount = view.getUint32(20, false), noncePrefix = fixed.slice(24, 32);
    const assetId = toHex(fixed.slice(32, 48)), mimeLength = view.getUint16(48, false);
    if (version !== TESTAGRAM_MEDIA_VERSION || algorithm !== 1 || headerLength !== FIXED_HEADER_BYTES + mimeLength || mimeLength < 1 || mimeLength > 100) {
      throw new TypeError("Unsupported Testagram encrypted media header");
    }
    if (chunkSize < 64 * 1024 || chunkSize > 1024 * 1024) throw new RangeError("Unsafe encrypted media chunk size");
    if (plaintextBig < 1n || plaintextBig > BigInt(limits.maxPlaintextBytes ?? 50 * 1024 * 1024)) {
      throw new RangeError("Encrypted media exceeds the local playback limit");
    }
    const plaintextBytes = Number(plaintextBig);
    const expectedCount = Math.ceil(plaintextBytes / chunkSize);
    if (chunkCount !== expectedCount || chunkCount < 1) throw new TypeError("Encrypted media chunk manifest is invalid");
    const mimeBytes = await input.readExact(mimeLength);
    const mimeType = new TextDecoder("utf-8", { fatal: true }).decode(mimeBytes);
    if (!/^(image\/(jpeg|png|gif|webp|avif)|video\/(mp4|webm|ogg))$/.test(mimeType)) {
      throw new TypeError("Encrypted media declares an unsupported original MIME type");
    }
    const header = new Uint8Array(headerLength);
    header.set(fixed);
    header.set(mimeBytes, FIXED_HEADER_BYTES);
    const metadata: EncryptedMediaMetadata = {
      version, assetId, mimeType, plaintextBytes,
      ciphertextBytes: plaintextBytes + chunkCount * GCM_TAG_BYTES + headerLength,
      chunkSize, chunkCount,
    };
    const output = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          if (index >= chunkCount) {
            await input.assertEnd();
            controller.close();
            return;
          }
          const plainLength = Math.min(chunkSize, plaintextBytes - index * chunkSize);
          const encrypted = await input.readExact(plainLength + GCM_TAG_BYTES);
          const aad = new Uint8Array(header.byteLength + 4);
          aad.set(header);
          new DataView(aad.buffer).setUint32(header.byteLength, index, false);
          const plaintext = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: asArrayBuffer(makeNonce(noncePrefix, index)), additionalData: asArrayBuffer(aad), tagLength: 128 },
            key,
            asArrayBuffer(encrypted),
          );
          controller.enqueue(new Uint8Array(plaintext));
          index++;
        } catch (error) {
          controller.error(error);
          await input.cancel(error);
        }
      },
      async cancel(reason) { await input.cancel(reason); },
    });
    let index = 0;
    return { stream: output, metadata };
  } catch (error) {
    await input.cancel(error);
    throw error;
  }
}

