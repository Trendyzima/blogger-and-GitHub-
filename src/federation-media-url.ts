/**
 * Accept only externally addressable HTTPS media origins for direct browser
 * loading. This is a client-side SSRF/privacy guard, not a DNS proof: media is
 * still loaded only after an explicit user action and never fetched by Main.
 */
export function safeFederatedMediaUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return "";
    if (parsed.port && parsed.port !== "443") return "";
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || !host.includes(".") || host.includes(":")) return "";
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return "";
    if (/(?:^|\.)(?:localhost|local|internal|test|invalid|example|lan|home|corp|arpa)$/.test(host)) return "";
    return parsed.toString();
  } catch {
    return "";
  }
}
