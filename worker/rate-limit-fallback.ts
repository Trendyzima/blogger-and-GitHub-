export function isD1DailyRowReadLimitError(error: unknown): boolean {
  const message = String(error instanceof Error ? error.message : error || "");
  return /D1's free tier daily row read limit/i.test(message) ||
    (/D1_ERROR:\\s*7500\\b/i.test(message) && /daily.*row.*read|row.*read.*limit/i.test(message));
}

export async function oauthD1ReadQuotaFallback(input: {
  scope: string; error: unknown; subject: string; now: number;
  limiter?: { limit(input: { key: string; delta?: number }): Promise<{ success: boolean }> };
  digest: (value: string) => Promise<string>;
}): Promise<boolean | null> {
  if (input.scope !== "oauth-start" || !isD1DailyRowReadLimitError(input.error) || !input.limiter) return null;
  const key = await input.digest("oauth-start:d1-read-quota|" + input.subject + "|" + Math.floor(input.now / 120));
  const result = await input.limiter.limit({ key, delta: 90 });
  return !result.success;
}
