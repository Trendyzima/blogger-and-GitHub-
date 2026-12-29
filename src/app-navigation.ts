export type AppPage =
  | "home" | "mentions" | "post" | "videos" | "video-history" | "posts"
  | "hashtags" | "search" | "explore" | "news" | "sports" | "notifications" | "messages"
  | "profile" | "saved" | "people" | "trending" | "media" | "settings"
  | "about" | "pages" | "communities" | "events" | "questions" | "moderation"
  | "marketplace" | "monetization" | "feeds" | "curation" | "federation" | "desk";

export const APP_ROUTES: readonly AppPage[] = [
  "home", "mentions", "post", "videos", "video-history", "posts", "hashtags",
  "search", "explore", "news", "sports", "notifications", "messages", "profile", "saved",
  "people", "trending", "media", "settings", "about", "pages", "communities",
  "questions", "events", "moderation", "marketplace", "monetization", "feeds", "curation",
  "federation", "desk",
];
const APP_ROUTE_SET: ReadonlySet<string> = new Set(APP_ROUTES);
export function isAppPage(value: string): value is AppPage { return APP_ROUTE_SET.has(value); }

export const PRIMARY_NAV_ITEMS = [
  { page: "home", label: "Home", icon: "⌂" },
  { page: "explore", label: "Explore", icon: "✦" },
  { page: "search", label: "Search", icon: "⌕", ariaLabel: "Open unified search" },
  { page: "feeds", label: "Feeds", icon: "☷" },
  { page: "videos", label: "Reels", icon: "▷" },
  { page: "communities", label: "Communities", icon: "◉" },
  { page: "questions", label: "Ask", icon: "❔" },
] as const satisfies readonly { page: AppPage; label: string; icon: string; ariaLabel?: string }[];

export const MOBILE_NAV_ITEMS = [
  { page: "home", label: "Home", icon: "⌂" },
  { page: "explore", label: "Explore", icon: "✦" },
  { page: "search", label: "Search", icon: "⌕" },
  { page: "questions", label: "Ask", icon: "❔" },
  { page: "videos", label: "Reels", icon: "▷" },
  { page: "notifications", label: "Alerts", icon: "♧" },
  { page: "profile", label: "Profile", icon: "◉" },
] as const satisfies readonly { page: AppPage; label: string; icon: string }[];

export const APP_NAV_ITEMS = [
  { page: "home", label: "Home feed", icon: "⌂", section: "Discover" },
  { page: "desk", label: "Social Desk", icon: "▥", section: "Discover" },
  { page: "explore", label: "Explore", icon: "✦", section: "Discover" },
  { page: "search", label: "Search everything", icon: "⌕", section: "Discover" },
  { page: "posts", label: "All posts", icon: "▤", section: "Discover" },
  { page: "videos", label: "Reels", icon: "▷", section: "Discover" },
  { page: "hashtags", label: "Hashtags", icon: "#", section: "Discover" },
  { page: "trending", label: "Trending", icon: "↗", section: "Discover" },
  { page: "news", label: "News", icon: "▤", section: "Discover" },
  { page: "sports", label: "Sports", icon: "⚽", section: "Discover" },
  { page: "people", label: "People", icon: "♙", section: "Community" },
  { page: "communities", label: "Communities", icon: "◉", section: "Community" },
  { page: "events", label: "Events", icon: "▦", section: "Community" },
  { page: "questions", label: "Questions & answers", icon: "❔", section: "Community" },
  { page: "pages", label: "Community Pages", icon: "▣", section: "Community" },
  { page: "federation", label: "Fediverse", icon: "◎", section: "Community" },
  { page: "feeds", label: "Custom feeds", icon: "☷", section: "Community" },
  { page: "curation", label: "Lists & starter packs", icon: "✦", section: "Community" },
  { page: "notifications", label: "Notifications", icon: "♧", section: "Your account" },
  { page: "messages", label: "Messages", icon: "✉", section: "Your account" },
  { page: "mentions", label: "Mentions", icon: "@", section: "Your account" },
  { page: "profile", label: "My profile", icon: "◉", section: "Your account" },
  { page: "saved", label: "Saved posts", icon: "▣", section: "Your account" },
  { page: "video-history", label: "History", icon: "◷", section: "Your account" },
  { page: "media", label: "Photos & media", icon: "▧", section: "Your account" },
  { page: "marketplace", label: "Marketplace", icon: "♧", section: "Creator tools" },
  { page: "monetization", label: "Creator Studio", icon: "✦", section: "Creator tools" },
  { page: "moderation", label: "Moderation", icon: "⚑", section: "Creator tools", moderatorOnly: true },
  { page: "settings", label: "Settings", icon: "⚙", section: "Account" },
  { page: "about", label: "About Testagram", icon: "ⓘ", section: "Account" },
] as const satisfies readonly { page: AppPage; label: string; icon: string; section: string; moderatorOnly?: boolean }[];

export const RAIL_NAV_ITEMS = [
  { page: "home", label: "Home", icon: "⌂" },
  { page: "explore", label: "Explore", icon: "✦" },
  { page: "feeds", label: "Feeds", icon: "☷" },
  { page: "videos", label: "Reels", icon: "▷" },
  { page: "communities", label: "Communities", icon: "◉" },
  { page: "questions", label: "Ask", icon: "❔" },
  { page: "messages", label: "Messages", icon: "✉" },
  { page: "notifications", label: "Alerts", icon: "♧" },
] as const satisfies readonly { page: AppPage; label: string; icon: string }[];
