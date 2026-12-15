export type GoogleAccountIdentity = {
  sub: unknown;
  email: unknown;
  emailVerified: unknown;
};

function normalizedEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function verified(value: unknown): boolean {
  return value === true || value === 1 || value === "true";
}

/**
 * A Blogger grant is valid only for the exact verified Google account used
 * to sign in to Testagram. Email equality alone is not an account identifier:
 * the immutable Google subject must match as well.
 */
export function isSameVerifiedGoogleIdentity(
  testagram: GoogleAccountIdentity,
  blogger: GoogleAccountIdentity,
): boolean {
  const testagramSub = typeof testagram.sub === "string" ? testagram.sub.trim() : "";
  const bloggerSub = typeof blogger.sub === "string" ? blogger.sub.trim() : "";
  const testagramEmail = normalizedEmail(testagram.email);
  const bloggerEmail = normalizedEmail(blogger.email);
  return !!testagramSub && testagramSub === bloggerSub &&
    !!testagramEmail && testagramEmail === bloggerEmail &&
    verified(testagram.emailVerified) && verified(blogger.emailVerified);
}
