type GoogleMemberIdentity = { google_sub?: string | null; email?: string | null };
type GoogleVerifiedIdentity = {
  sub?: string | null;
  email?: string | null;
  email_verified?: boolean | string | null;
};

/**
 * Bind every Blogger/Gmail OAuth grant to the exact Google account used for
 * Testagram sign-in. The immutable Google subject is authoritative; the
 * verified email equality is an additional explicit product requirement.
 */
export function googleIdentityMatches(
  member: GoogleMemberIdentity,
  identity: GoogleVerifiedIdentity
): boolean {
  const memberEmail = typeof member.email === "string" ? member.email.trim().toLowerCase() : "";
  const googleEmail = typeof identity.email === "string" ? identity.email.trim().toLowerCase() : "";
  const verified = identity.email_verified === true || identity.email_verified === "true";
  return !!member.google_sub && !!identity.sub && member.google_sub === identity.sub &&
    !!memberEmail && !!googleEmail && memberEmail === googleEmail && verified;
}
