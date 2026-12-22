import React from "react";
import "./about-experience.css";

type AboutExperienceProps = {
  loadedPosts: number;
  discoveredPages: number;
  availableNotifications: number;
  signedIn: boolean;
  onExplore: () => void;
  onPages: () => void;
  onVideos: () => void;
  onPeople: () => void;
  onSignIn: () => void;
};

export function AboutExperience({
  loadedPosts,
  discoveredPages,
  availableNotifications,
  signedIn,
  onExplore,
  onPages,
  onVideos,
  onPeople,
  onSignIn,
}: AboutExperienceProps) {
  const metrics = [
    { value: loadedPosts, label: "Posts loaded in your feed", action: onExplore },
    { value: discoveredPages, label: "Pages discovered", action: onPages },
    { value: availableNotifications, label: "Notifications available", action: onPeople },
  ];

  return (
    <section className="directory-panel about-experience" aria-labelledby="about-experience-title">
      <header className="about-experience-hero">
        <span className="about-experience-kicker">THE TESTAGRAM NETWORK</span>
        <h2 id="about-experience-title">Your world. Your community.</h2>
        <p>
          Testagram brings people, publishing, communities and conversations into one
          connected social experience. Your identity and social relationships stay on
          Testagram; Blogger remains an optional publishing home that each member owns.
        </p>
        <div className="about-experience-actions">
          <button type="button" onClick={onExplore}>Explore the network</button>
          {!signedIn && <button type="button" className="about-experience-secondary" onClick={onSignIn}>Join Testagram</button>}
        </div>
      </header>

      <div className="about-experience-live" aria-label="Live application data">
        <div className="about-experience-live-heading">
          <span>LIVE APPLICATION SNAPSHOT</span>
          <small>Updates as your Testagram data loads</small>
        </div>
        <div className="about-experience-metrics">
          {metrics.map(metric => (
            <button type="button" key={metric.label} onClick={metric.action}>
              <strong>{metric.value.toLocaleString()}</strong>
              <span>{metric.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="about-experience-grid">
        <button type="button" onClick={onPeople}>
          <span aria-hidden="true">◎</span>
          <strong>People and profiles</strong>
          <small>Find members, follow creators and build real connections.</small>
        </button>
        <button type="button" onClick={onPages}>
          <span aria-hidden="true">▣</span>
          <strong>Community Pages</strong>
          <small>Discover public Pages, follow updates and join conversations.</small>
        </button>
        <button type="button" onClick={onVideos}>
          <span aria-hidden="true">▷</span>
          <strong>Video and publishing</strong>
          <small>Explore member-owned Blogger media and source-linked video posts.</small>
        </button>
        <button type="button" onClick={onExplore}>
          <span aria-hidden="true">✦</span>
          <strong>Discovery</strong>
          <small>Explore posts, topics and conversations from across the network.</small>
        </button>
      </div>
      <p className="about-experience-footnote">
        Counts reflect records currently loaded by this app session, not platform-wide totals.
        Dynamic features use the Main API and each member’s own connected publishing sources.
      </p>
    </section>
  );
}
