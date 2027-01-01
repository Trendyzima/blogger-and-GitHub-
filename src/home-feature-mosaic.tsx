import React from "react";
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
      { page: "desk", label: "Social Desk", detail: "Monitor multiple timelines in one workspace", icon: "▥", tone: "cyan" },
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

const HOME_GROUPS = GROUPS.filter(group => group.id === "discover");
const EXPLORER_GROUPS = GROUPS.filter(group => group.id !== "discover");

export function HomeFeatureMosaic({ onNavigate, isModerator = false }: {
  onNavigate: (page: AppPage) => void;
  isModerator?: boolean;
}) {
  const visibleGroups = HOME_GROUPS.map(group => ({ ...group, features: group.features.filter(feature => feature.page !== "moderation" || isModerator) }));
  const featureCount = visibleGroups.reduce((count, group) => count + group.features.length, 0);
  return <section className="home-feature-mosaic" aria-labelledby="home-feature-mosaic-title">
    <header className="home-feature-mosaic-heading">
      <div><span className="home-feature-mosaic-kicker">YOUR TESTAGRAM · ONE CONNECTED WORLD</span><h2 id="home-feature-mosaic-title">Find your next space</h2><p>A focused starting point for fresh creators, topics and conversations.</p></div>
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


export function ExploreDestinationDirectory({ onNavigate, isModerator = false }: {
  onNavigate: (page: AppPage) => void;
  isModerator?: boolean;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const groups = EXPLORER_GROUPS.map(group => ({
    ...group,
    features: group.features.filter(feature => feature.page !== "moderation" || isModerator),
  }));
  return <section className={"explore-destination-directory" + (expanded ? " is-expanded" : " is-collapsed")} aria-labelledby="explore-destination-directory-title" data-testid="explore-destination-directory">
    <header className="explore-destination-heading">
      <div><span className="home-feature-mosaic-kicker">YOUR TESTAGRAM · ALL DESTINATIONS</span><h3 id="explore-destination-directory-title">Explore all of Testagram</h3><p>Find your people, manage your space and build something new.</p></div>
      <span className="home-feature-mosaic-count">{groups.reduce((total, group) => total + group.features.length, 0)} destinations</span>
      <button type="button" className="explore-destination-toggle" aria-expanded={expanded} aria-controls={expanded ? "explore-destination-groups" : undefined} onClick={() => setExpanded(value => !value)}>{expanded ? "Hide destinations" : "Browse destinations"} <span aria-hidden="true">{expanded ? "↑" : "↓"}</span></button>
    </header>
    {expanded && <div className="explore-destination-groups" id="explore-destination-groups">
      {groups.map(group => <section className="explore-destination-group" key={group.id} aria-labelledby={"explore-destination-group-" + group.id}>
        <header><div><h4 id={"explore-destination-group-" + group.id}>{group.title}</h4><p>{group.description}</p></div><span>{group.features.length.toString().padStart(2, "0")}</span></header>
        <div className="home-feature-grid">
          {group.features.map(feature => <button type="button" className={"home-feature-tile tone-" + feature.tone} key={feature.page} onClick={() => onNavigate(feature.page)} aria-label={feature.label + ": " + feature.detail}>
            <span className="home-feature-icon" aria-hidden="true">{feature.icon}</span><span className="home-feature-copy"><b>{feature.label}</b><small>{feature.detail}</small></span><span className="home-feature-arrow" aria-hidden="true">↗</span>
          </button>)}
        </div>
      </section>)}
    </div>}
  </section>;
}
