/**
 * Bounded-memory SHA-256 identity for a local video file.
 * Each 8 MiB upload-aligned block is hashed independently, then the ordered
 * block digests are hashed into one stable 64-character file fingerprint.
 */
export const YOUTUBE_FILE_FINGERPRINT_CHUNK_BYTES = 8 * 1024 * 1024;

export async function fingerprintYouTubeFile(file: Blob): Promise<string> {
  if (!file || file.size < 1) throw new TypeError("A non-empty video file is required");
  const blockDigests: Uint8Array[] = [];
  for (let offset = 0; offset < file.size; offset += YOUTUBE_FILE_FINGERPRINT_CHUNK_BYTES) {
    const end = Math.min(offset + YOUTUBE_FILE_FINGERPRINT_CHUNK_BYTES, file.size);
    const block = await file.slice(offset, end).arrayBuffer();
    blockDigests.push(new Uint8Array(await crypto.subtle.digest("SHA-256", block)));
  }
  const orderedDigests = new Uint8Array(blockDigests.length * 32);
  blockDigests.forEach((digest, index) => orderedDigests.set(digest, index * 32));
  const fingerprint = new Uint8Array(await crypto.subtle.digest("SHA-256", orderedDigests));
  return Array.from(fingerprint, byte => byte.toString(16).padStart(2, "0")).join("");
}
