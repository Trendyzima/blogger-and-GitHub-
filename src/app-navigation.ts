export type AppPage =
  | "home" | "mentions" | "post" | "videos" | "video-history" | "posts"
  | "hashtags" | "search" | "explore" | "notifications" | "messages"
  | "profile" | "saved" | "people" | "trending" | "media" | "settings"
  | "about" | "pages" | "communities" | "questions" | "moderation"
  | "marketplace" | "monetization" | "feeds" | "curation" | "federation";

export const APP_ROUTES: readonly AppPage[] = [
  "home", "mentions", "post", "videos", "video-history", "posts", "hashtags",
  "search", "explore", "notifications", "messages", "profile", "saved",
  "people", "trending", "media", "settings", "about", "pages", "communities",
  "questions", "moderation", "marketplace", "monetization", "feeds", "curation",
  "federation",
];
const APP_ROUTE_SET: ReadonlySet<string> = new Set(APP_ROUTES);
export function isAppPage(value: string): value is AppPage { return APP_ROUTE_SET.has(value); }

export const PRIMARY_NAV_ITEMS = [
  { page: "home", label: "Home", icon: "⌂" },
  { page: "search", label: "Search", icon: "⌕", ariaLabel: "Open unified search" },
  { page: "feeds", label: "Feeds", icon: "☷" },
  { page: "videos", label: "Videos", icon: "▷" },
  { page: "posts", label: "Posts", icon: "▤" },
  { page: "hashtags", label: "Tags", icon: "#" },
  { page: "marketplace", label: "Market", icon: "♧" },
  { page: "pages", label: "Pages", icon: "▣" },
  { page: "communities", label: "Groups", icon: "◉" },
] as const satisfies readonly { page: AppPage; label: string; icon: string; ariaLabel?: string }[];

export const MOBILE_NAV_ITEMS = [
  { page: "home", label: "Home", icon: "⌂" },
  { page: "explore", label: "Explore", icon: "✦" },
  { page: "search", label: "Search", icon: "⌕" },
  { page: "videos", label: "Videos", icon: "▷" },
  { page: "notifications", label: "Alerts", icon: "♧" },
  { page: "profile", label: "Profile", icon: "◉" },
] as const satisfies readonly { page: AppPage; label: string; icon: string }[];
