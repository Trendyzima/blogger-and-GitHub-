import React from "react";
import "./discovery.css";
import { rankDiscoverySignals, type DiscoveryPost } from "./discovery-signals";

export function DiscoveryInsights({
  posts,
  onHashtag,
  onTopic,
}: {
  posts: DiscoveryPost[];
  onHashtag: (tag: string) => void;
  onTopic: (topic: string) => void;
}) {
  const ranked = React.useMemo(() => rankDiscoverySignals(posts), [posts]);

  return (
    <section className="discovery-insights" aria-label="Testagram discovery intelligence">
      <div className="discovery-heading">
        <div>
          <span className="eyebrow">TRENDING DISCOVERY</span>
          <h3>What the community is discussing</h3>
          <p>
            Signals come from posts already loaded in Testagram. Hashtags use recency;
            rising topics compare the last three days with the previous eleven—not likes
            or manufactured engagement.
          </p>
        </div>
        <span className="discovery-source">Live feed signals</span>
      </div>
      <div className="discovery-columns">
        <div>
          <h4>Hashtag suggestions</h4>
          <div className="discovery-chips">
            {ranked.tags.length ? (
              ranked.tags.map((item) => (
                <button key={item.tag} onClick={() => onHashtag(item.tag)}>
                  #{item.tag}<small>{item.count}</small>
                </button>
              ))
            ) : (
              <span className="discovery-empty">Hashtags appear as posts load.</span>
            )}
          </div>
        </div>
        <div>
          <h4>Rising discussion topics</h4>
          <div className="discovery-topics">
            {ranked.topics.length ? (
              ranked.topics.map((item, index) => (
                <button key={item.term} onClick={() => onTopic(item.term)}>
                  <b>{index + 1}</b>
                  <span>
                    {item.term}
                    {item.rising && <em className="discovery-rising">Rising</em>}
                    <small>{item.count} post titles</small>
                  </span>
                </button>
              ))
            ) : (
              <span className="discovery-empty">Topics appear as posts load.</span>
            )}
          </div>
        </div>
      </div>
      <footer className="discovery-footer">
        Analyzed {posts.length} posts currently loaded in the feed. Personalized ranking
        and member preferences remain with Testagram&apos;s existing feed engine.
      </footer>
    </section>
  );
}
