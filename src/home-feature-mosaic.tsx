import type { AppPage } from "./app-navigation";

type Feature = { page: AppPage; label: string; detail: string; icon: string; tone: string };
type FeatureGroup = { id: string; title: string; description: string; features: Feature[] };

const GROUPS: FeatureGroup[] = [
  {
    id: "discover",
    title: "Discover",
    description: "Find what is happening across Testagram.",
    features: [
      { page: "explore", label: "Explore", detail: "Fresh creators and conversations", icon: "✦", tone: "violet" },
      { page: "search", label: "Search everything", detail: "People, posts, videos and more", icon: "⌕", tone: "blue" },
      { page: "trending", label: "Trending", detail: "Topics gaining momentum", icon: "↗", tone: "orange" },
      { page: "posts", label: "All posts", detail: "Browse the public conversation", icon: "▤", tone: "cyan" },
      { page: "videos", label: "Watch videos", detail: "Clips from across the community", icon: "▷", tone: "pink" },
      { page: "hashtags", label: "Topics & hashtags", detail: "Follow the subjects you love", icon: "#", tone: "green" },
      { page: "media", label: "Photos & media", detail: "Your registered media library", icon: "▧", tone: "gold" },
    ],
  },
  {
    id: "community",
    title: "Community",
    description: "Meet people and build spaces around shared interests.",
    features: [
      { page: "communities", label: "Communities", detail: "Join topic-led discussions", icon: "◉", tone: "green" },
      { page: "pages", label: "Community Pages", detail: "Follow publications and creators", icon: "▣", tone: "blue" },
      { page: "people", label: "People", detail: "Find and follow creators", icon: "♙", tone: "violet" },
      { page: "questions", label: "Questions & answers", detail: "Ask, answer and learn together", icon: "❔", tone: "orange" },
      { page: "feeds", label: "Custom feeds", detail: "Build timelines around your interests", icon: "☷", tone: "cyan" },
      { page: "federation", label: "Fediverse", detail: "Explore the connected social web", icon: "◎", tone: "pink" },
      { page: "curation", label: "Lists & starter packs", detail: "Organize people and discoveries", icon: "✧", tone: "gold" },
    ],
  },
  {
    id: "your-space",
    title: "Your space",
    description: "Pick up where you left off and stay connected.",
    features: [
      { page: "home", label: "Home timeline", detail: "Your unified For you feed", icon: "⌂", tone: "blue" },
      { page: "profile", label: "Your profile", detail: "Your public Testagram identity", icon: "◉", tone: "violet" },
      { page: "messages", label: "Messages", detail: "Private conversations", icon: "✉", tone: "cyan" },
      { page: "notifications", label: "Notifications", detail: "Replies, follows and activity", icon: "♧", tone: "orange" },
      { page: "saved", label: "Saved posts", detail: "Your personal reading list", icon: "▣", tone: "gold" },
      { page: "mentions", label: "Mentions", detail: "Conversations that include you", icon: "@", tone: "pink" },
      { page: "video-history", label: "Video history", detail: "Continue watching", icon: "◷", tone: "green" },
    ],
  },
  {
    id: "create-grow",
    title: "Create & grow",
    description: "Tools for creators, businesses and the wider platform.",
    features: [
      { page: "marketplace", label: "Marketplace", detail: "Products and creator commerce", icon: "♧", tone: "orange" },
      { page: "monetization", label: "Creator Studio", detail: "Creator tools and monetization", icon: "✳", tone: "violet" },
      { page: "moderation", label: "Moderation", detail: "Community safety and reports", icon: "⚑", tone: "pink" },
      { page: "settings", label: "Settings", detail: "Account and preferences", icon: "⚙", tone: "cyan" },
      { page: "about", label: "About Testagram", detail: "Our platform and principles", icon: "ⓘ", tone: "blue" },
    ],
  },
];

export function HomeFeatureMosaic({ onNavigate, isModerator = false }: {
  onNavigate: (page: AppPage) => void;
  isModerator?: boolean;
}) {
  const visibleGroups = GROUPS.map(group => ({ ...group, features: group.features.filter(feature => feature.page !== "moderation" || isModerator) }));
  const featureCount = visibleGroups.reduce((count, group) => count + group.features.length, 0);
  return <section className="home-feature-mosaic" aria-labelledby="home-feature-mosaic-title">
    <header className="home-feature-mosaic-heading">
      <div><span className="home-feature-mosaic-kicker">YOUR TESTAGRAM · ONE CONNECTED WORLD</span><h2 id="home-feature-mosaic-title">Find your next space</h2><p>Everything you can do on Testagram, thoughtfully organized in one place.</p></div>
      <span className="home-feature-mosaic-count">{featureCount} destinations</span>
    </header>
    <div className="home-feature-mosaic-groups">
      {visibleGroups.map(group => {
        const features = group.features;
        return <section className="home-feature-group" key={group.id} aria-labelledby={"home-feature-group-" + group.id}>
          <header><div><h3 id={"home-feature-group-" + group.id}>{group.title}</h3><p>{group.description}</p></div><span>{features.length.toString().padStart(2, "0")}</span></header>
          <div className="home-feature-grid">
            {features.map((feature, index) => <button type="button" className={"home-feature-tile tone-" + feature.tone + (index === 0 ? " feature-tile-lead" : "")} key={feature.page} onClick={() => onNavigate(feature.page)} aria-label={feature.label + ": " + feature.detail}>
              <span className="home-feature-icon" aria-hidden="true">{feature.icon}</span><span className="home-feature-copy"><b>{feature.label}</b><small>{feature.detail}</small></span><span className="home-feature-arrow" aria-hidden="true">↗</span>
            </button>)}
          </div>
        </section>;
      })}
    </div>
  </section>;
}
