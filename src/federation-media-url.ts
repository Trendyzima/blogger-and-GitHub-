/**
 * Accept only externally addressable HTTPS origins for direct browser loading.
 * This is a client-side URL guard, not DNS proof: the browser still resolves the
 * hostname. Do not treat it as permission for the Worker to fetch remote media.
 */
export function safeFederatedMediaUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return "";
    if (parsed.port && parsed.port !== "443") return "";
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || !host.includes(".") || host.includes(":")) return "";
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return "";
    const reservedSuffixes = [
      ".localhost", ".local", ".internal", ".test", ".invalid", ".example",
      ".onion", ".lan", ".home", ".corp", ".arpa",
      ".nip.io", ".sslip.io", ".xip.io", ".localtest.me", ".lvh.me",
      ".localhost.direct", ".traefik.me", ".vcap.me"
    ];
    if (host === "localhost" || reservedSuffixes.some(suffix => host.endsWith(suffix))) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}
