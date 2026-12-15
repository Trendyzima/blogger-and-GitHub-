import { bloggerMediaSignatureMatches } from "./blogger-media.ts";

export const MAIL2BLOGGER_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif"]);

export function normalizeMail2BloggerAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const address = value.trim().toLowerCase();
  if (address.length > 254 || !/^[a-z0-9][a-z0-9._+-]{0,63}@blogger\.com$/.test(address)) return null;
  const local = address.slice(0, address.lastIndexOf("@"));
  const separator = local.lastIndexOf(".");
  if (separator < 1 || separator === local.length - 1) return null;
  return address;
}

export function safeMailAttachmentFilename(value: string): string {
  const normalized = String(value || "upload").normalize("NFKD");
  const safe = normalized.replace(/[^\x20-\x7e]/g, "_").replace(/[\\/\r\n";<>]/g, "_").trim().slice(0, 120);
  return safe || "upload";
}

function base64(bytes: Uint8Array): string {
  let output = "";
  const chunkSize = 0x6000; // divisible by three so independently encoded chunks concatenate safely
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    let binary = "";
    for (let index = 0; index < chunk.length; index += 0x6000) {
      binary += String.fromCharCode(...chunk.subarray(index, Math.min(index + 0x6000, chunk.length)));
    }
    output += btoa(binary);
  }
  return output;
}

function wrapBase64(value: string): string {
  const lines: string[] = [];
  for (let index = 0; index < value.length; index += 76) lines.push(value.slice(index, index + 76));
  return lines.join("\r\n");
}

/**
 * Builds an RFC 822 MIME email for Gmail's documented upload URI
 * (/upload/gmail/v1/users/me/messages/send?uploadType=media).
 * The MIME attachment is then delivered to Blogger's official Mail2Blogger
 * address; this is not a Blogger REST binary-upload endpoint.
 */
export function buildMail2BloggerMimeMessage(input: {
  to: string;
  marker: string;
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
}): string {
  const to = normalizeMail2BloggerAddress(input.to);
  const mimeType = String(input.mimeType || "").toLowerCase();
  const marker = String(input.marker || "");
  if (!to) throw new TypeError("A valid Blogger Post using email address is required");
  if (!/^testagram-upload-[A-Za-z0-9_-]{12,80}$/.test(marker)) throw new TypeError("Invalid Testagram upload marker");
  if (!IMAGE_MIMES.has(mimeType)) throw new TypeError("Mail2Blogger in-app ingestion currently supports images only");
  if (!(input.bytes instanceof Uint8Array) || input.bytes.length < 1 || input.bytes.length > MAIL2BLOGGER_IMAGE_MAX_BYTES) {
    throw new RangeError("Blogger email image attachments must be between 1 byte and 3 MB");
  }
  if (!bloggerMediaSignatureMatches(mimeType, input.bytes.subarray(0, 64))) {
    throw new TypeError("The image bytes do not match the declared file type");
  }

  const filename = safeMailAttachmentFilename(input.filename);
  const boundary = "testagram_" + marker;
  const subject = "Testagram upload " + marker;
  const attachment = wrapBase64(base64(input.bytes));
  return [
    "To: " + to,
    "Subject: " + subject,
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    "",
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    "Testagram is importing an image into this Blogger draft. Reference: " + marker,
    "#end",
    "--" + boundary,
    'Content-Type: ' + mimeType + '; name="' + filename + '"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="' + filename + '"',
    "",
    attachment,
    "--" + boundary + "--",
    ""
  ].join("\r\n");
}


/** Minimum spacing between provider reconciliation attempts for any Blogger media upload. */
export const MEDIA_UPLOAD_RECONCILIATION_INTERVAL_MS = 10_000;

/**
 * Blogger may take several seconds to ingest email images or expose a newly
 * created editor draft. Avoid listing drafts on every client status poll;
 * invalid timestamps fail open so a job can recover after a worker restart.
 */
export function isMediaUploadReconciliationDue(lastAttemptAt: unknown, now = Date.now()): boolean {
  const lastAttempt = typeof lastAttemptAt === "number" ? lastAttemptAt : Date.parse(String(lastAttemptAt ?? ""));
  if (!Number.isFinite(lastAttempt) || !Number.isFinite(now)) return true;
  return now - lastAttempt >= MEDIA_UPLOAD_RECONCILIATION_INTERVAL_MS;
}

// Backward-compatible aliases for existing callers and historical tests.
export const MAIL2BLOGGER_RECONCILIATION_INTERVAL_MS = MEDIA_UPLOAD_RECONCILIATION_INTERVAL_MS;
export const isMail2BloggerReconciliationDue = isMediaUploadReconciliationDue;
