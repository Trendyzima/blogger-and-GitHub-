/**
 * Blogger's users/self/blogs endpoint includes blogs a Google account can only
 * read. Testagram must only register destinations the account can publish to.
 */
export function isWritableBloggerRole(role: unknown): boolean {
  const normalized = String(role ?? "").trim().toUpperCase();
  return normalized === "ADMIN" || normalized === "AUTHOR";
}
 

/**
 * Blogger's own API returns legitimate blog URLs with either http or https.
 * Accept both, reject unsafe schemes/credentials, and upgrade Blogger-owned
 * domains to HTTPS where Blogger supports its canonical secure host.
 */
export function normalizeBloggerBlogUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== "http:" && url.protocol !== "https:") ||
        !url.hostname || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const bloggerHosted = host === "blogger.com" || host.endsWith(".blogger.com") ||
      host === "blogspot.com" || host.endsWith(".blogspot.com");
    if (url.protocol === "http:" && bloggerHosted) url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}
