import { classifyD1QuotaFailure } from "./d1-quota.ts";

export function isD1DailyRowReadLimitError(error: unknown): boolean {
  return classifyD1QuotaFailure(error) === "rows_read";
}

export function isD1DailyRowWriteLimitError(error: unknown): boolean {
  return classifyD1QuotaFailure(error) === "rows_written";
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
  const key = await input.digest(input.scope + ":d1-quota|" + input.subject + "|" + Math.floor(input.now / 120));
  const result = await input.limiter.limit({ key, delta: bloggerDiscoveryAdmission ? 20 : 90 });
  return !result.success;
}
