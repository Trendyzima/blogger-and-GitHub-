export type D1QuotaResource = "rows_read" | "rows_written";

const D1_READ_LIMIT =
  "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";
const D1_WRITE_LIMIT =
  "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

/**
 * Classify only explicit daily D1 row-limit failures.
 *
 * Generic database, SQLite, transport, CPU, application and Worker errors
 * deliberately return null. Numeric codes are accepted only with corroborating
 * resource-specific text; code-only signals are insufficient.
 */
export function classifyD1QuotaFailure(error: unknown): D1QuotaResource | null {
  const message = String(error instanceof Error ? error.message : error || "").trim();
  const normalized = message.replace(/^D1_ERROR:\s*/i, "").trim();
  if (normalized === D1_READ_LIMIT) return "rows_read";
  if (normalized === D1_WRITE_LIMIT) return "rows_written";

  if (/D1_ERROR:\s*7500\b/i.test(message) &&
      /\b(row reads?|read limit|read quota|reads)\b/i.test(message)) {
    return "rows_read";
  }
  if (/D1_ERROR:\s*7500\b/i.test(message) &&
      /\b(row writes?|write limit|write quota|writes)\b/i.test(message)) {
    return "rows_written";
  }
  if (/D1_ERROR:\s*7501\b/i.test(message) &&
      /\b(over capacity|capacity)\b/i.test(message)) {
    return "rows_written";
  }
  return null;
}

export function isD1ReadCapacityError(error: unknown): boolean {
  return classifyD1QuotaFailure(error) === "rows_read";
}

export function isD1WriteCapacityError(error: unknown): boolean {
  return classifyD1QuotaFailure(error) === "rows_written";
}