/**
 * Build a deterministic SHA-256 tree fingerprint without loading the complete
 * media file into memory. WebCrypto digest() is not streaming, so each bounded
 * chunk is hashed independently and the ordered chunk digests are hashed as a
 * versioned manifest. The upload identity remains content-sensitive while
 * peak hashing memory is bounded by one chunk plus the small digest manifest.
 *
 * This is an upload/reconciliation fingerprint, not a substitute for an
 * authenticated encryption tag or provider-side integrity verification.
 */
export async function fingerprintMediaFile(
  file: Pick<Blob, "size" | "slice">,
  chunkSize = 1024 * 1024,
): Promise<string> {
  if (!Number.isSafeInteger(file.size) || file.size < 1) {
    throw new RangeError("Cannot fingerprint an empty or invalid media file");
  }
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 64 * 1024 || chunkSize > 4 * 1024 * 1024) {
    throw new RangeError("Media fingerprint chunk size must be between 64 KiB and 4 MiB");
  }

  const digests: Uint8Array[] = [];
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const chunk = file.slice(offset, Math.min(file.size, offset + chunkSize));
    const bytes = await chunk.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    digests.push(new Uint8Array(digest));
  }

  const header = new TextEncoder().encode(
    "testagram-media-fingerprint:v2:" + file.size + ":" + chunkSize + ":",
  );
  const manifest = new Uint8Array(header.byteLength + digests.length * 32);
  manifest.set(header, 0);
  let cursor = header.byteLength;
  for (const digest of digests) {
    manifest.set(digest, cursor);
    cursor += digest.byteLength;
  }

  const root = new Uint8Array(await crypto.subtle.digest("SHA-256", manifest));
  let binary = "";
  for (const byte of root) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}
