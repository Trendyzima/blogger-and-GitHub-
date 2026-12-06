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
            Suggestions use public post titles and Blogger labels already loaded in Testagram.
            Topic momentum compares the latest three days with the previous eleven.
          </p>
        </div>
        <span className="discovery-source">Live feed signals</span>
      </div>
      <div className="discovery-columns">
        <div>
          <h4>Hashtag suggestions</h4>
          <div className="discovery-chips">
            {ranked.tags.length ? ranked.tags.map((item) => (
              <button key={item.tag} onClick={() => onHashtag(item.tag)}>
                #{item.tag}<small>{item.count}</small>
              </button>
            )) : <span className="discovery-empty">Hashtags appear as posts load.</span>}
          </div>
        </div>
        <div>
          <h4>Rising topics and phrases</h4>
          <div className="discovery-topics">
            {ranked.topics.length ? ranked.topics.map((item, index) => (
              <button key={item.term} onClick={() => onTopic(item.term)}>
                <b>{index + 1}</b>
                <span>
                  {item.term}
                  {item.rising && <em className="discovery-rising">Rising</em>}
                  <small>{item.count} post titles{item.phrase ? " · phrase" : ""}</small>
                </span>
              </button>
            )) : <span className="discovery-empty">Topics appear as posts load.</span>}
          </div>
        </div>
        <div>
          <h4>Places in the conversation</h4>
          <div className="discovery-topics">
            {ranked.places.length ? ranked.places.map((item, index) => (
              <button key={item.place} onClick={() => onTopic(item.place)}>
                <b>{index + 1}</b>
                <span>
                  {item.place}
                  {item.rising && <em className="discovery-rising">Rising</em>}
                  <small>{item.region} · {item.count} posts</small>
                </span>
              </button>
            )) : <span className="discovery-empty">Place trends appear when posts name a location.</span>}
          </div>
        </div>
      </div>
      <footer className="discovery-footer">
        Analyzed {posts.length} loaded posts. Place signals come only from public titles and labels—not GPS or private profile locations. Personalized feed ranking and member preferences stay in Testagram&apos;s existing Worker.
      </footer>
    </section>
  );
}


export function ComposerHashtagSuggestions({
  posts,
  selected,
  onSelect,
}: {
  posts: DiscoveryPost[];
  selected: string[];
  onSelect: (tag: string) => void;
}) {
  const suggestions = React.useMemo(() => {
    const existing = new Set(
      selected.map((tag) => tag.replace(/^#/, "").trim().toLocaleLowerCase()),
    );
    return rankDiscoverySignals(posts).tags
      .filter((item) => !existing.has(item.tag.toLocaleLowerCase()))
      .slice(0, 8);
  }, [posts, selected]);

  if (!suggestions.length) return null;

  return (
    <div className="compose-hashtag-suggestions" aria-label="Suggested hashtags">
      <span>Suggested from recent community posts</span>
      <div>
        {suggestions.map((item) => (
          <button
            type="button"
            key={item.tag}
            onClick={() => onSelect(item.tag)}
            aria-label={`Add hashtag ${item.tag}`}
          >
            + #{item.tag}
          </button>
        ))}
      </div>
    </div>
  );
}
