import type { AppPage } from "./app-navigation";

export type TestagramDeepLinkTarget =
  | { page: "post"; key: string }
  | { page: "profile"; userId: string }
  | { page: "profile"; author: string }
  | { page: Exclude<AppPage, "post" | "profile">; params?: Record<string, string | number | boolean | null | undefined> };

export type ParsedTestagramRoute = { page: AppPage; params: URLSearchParams };

const VALID_PAGES = new Set<AppPage>([
  "home", "mentions", "post", "videos", "video-history", "posts", "hashtags",
  "search", "explore", "notifications", "messages", "profile", "saved", "people",
  "trending", "media", "settings", "about", "pages", "communities", "questions",
  "moderation", "marketplace", "monetization", "feeds", "curation", "federation",
]);

export function parseTestagramHash(hash: string): ParsedTestagramRoute {
  const raw = hash.replace(/^#\/?/, "");
  const [path = "", query = ""] = raw.split("?", 2);
  const page = (path.split("/")[0] || "home") as AppPage;
  return { page: VALID_PAGES.has(page) ? page : "home", params: new URLSearchParams(query) };
}

export function buildTestagramDeepLink(
  target: TestagramDeepLinkTarget,
  origin = "https://testagram.site",
): string {
  const params = new URLSearchParams();
  if (target.page === "post") params.set("key", target.key);
  else if (target.page === "profile" && "userId" in target) params.set("userId", target.userId);
  else if (target.page === "profile" && "author" in target) params.set("author", target.author);
  else if ("params" in target && target.params) {
    for (const [key, value] of Object.entries(target.params)) {
      if (value !== null && value !== undefined && String(value).length) params.set(key, String(value));
    }
  }
  const query = params.toString();
  const base = new URL(origin);
  return base.origin + "/#/" + target.page + (query ? "?" + query : "");
}

export function buildTestagramHash(target: TestagramDeepLinkTarget, origin = "https://testagram.site"): string {
  return new URL(buildTestagramDeepLink(target, origin)).hash;
}

export function isInternalTestagramDeepLink(value: string, origin = "https://testagram.site"): boolean {
  try {
    const url = new URL(value, origin);
    return url.origin === new URL(origin).origin && (url.hash.startsWith("#/") || url.pathname === "/");
  } catch {
    return false;
  }
}
