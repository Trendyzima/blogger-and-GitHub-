/**
 * Blogger's users/self/blogs endpoint includes blogs a Google account can only
 * read. Testagram must only register destinations the account can publish to.
 */
export function isWritableBloggerRole(role: unknown): boolean {
  const normalized = String(role ?? "").trim().toUpperCase();
  return normalized === "ADMIN" || normalized === "AUTHOR";
}
