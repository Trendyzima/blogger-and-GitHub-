import { classifyD1QuotaFailure } from "./d1-quota.ts";

export function isD1DailyRowReadLimitError(error: unknown): boolean {
  const message = String(error instanceof Error ? error.message : error || "");
  return classifyD1QuotaFailure(error) === "rows_read" || /D1's free tier daily row read limit/i.test(message) ||
    (/D1_ERROR:\s*7500\b/i.test(message) && /daily.*row.*read|row.*read.*limit/i.test(message));
}

export function isD1DailyRowWriteLimitError(error: unknown): boolean {
  const message = String(error instanceof Error ? error.message : error || "");
  return classifyD1QuotaFailure(error) === "rows_written" || /D1's free tier daily row write limit/i.test(message) ||
    (/D1_ERROR:\s*7500\b/i.test(message) && /daily.*row.*write|row.*write.*limit/i.test(message));
}

export async function oauthD1ReadQuotaFallback(input: {
  scope: string; error: unknown; subject: string; now: number;
  limiter?: { limit(input: { key: string; delta?: number }): Promise<{ success: boolean }> };
  digest: (value: string) => Promise<string>;
}): Promise<boolean | null> {
  const oauthAdmission = input.scope === "oauth-start" && isD1DailyRowReadLimitError(input.error);
  // Blogger discovery is a read-first operation whose final D1 reconciliation
  // may be handed to the bounded journal. Keep its admission rate-limited even
  // when D1 cannot accept writes or has exhausted daily row reads.
  const bloggerDiscoveryAdmission = input.scope === "blogger:refresh" &&
    (isD1DailyRowReadLimitError(input.error) || isD1DailyRowWriteLimitError(input.error));
  if ((!oauthAdmission && !bloggerDiscoveryAdmission) || !input.limiter) return null;
  const key = await input.digest((oauthAdmission ? "oauth-start:d1-read-quota" : "blogger:refresh:d1-quota") + "|" + input.subject + "|" + Math.floor(input.now / 120));
  if (oauthAdmission) {
    const result = await input.limiter.limit({ key, delta: 90 });
    return !result.success;
  }
  const result = await input.limiter.limit({ key, delta: 20 });
  return !result.success;
}
