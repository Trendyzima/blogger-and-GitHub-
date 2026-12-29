import React from "react";
import { CommunityEvents } from "./community-events";
import "./events-workspace.css";

type CommunityOption = {
  id: string;
  name: string;
  description?: string;
  topic?: string;
  privacy?: string;
  members?: number;
  is_member?: number;
};

type Props = {
  apiBase: string;
  communities: CommunityOption[];
  onBrowseCommunities: () => void;
};

export function EventsWorkspace({ apiBase, communities, onBrowseCommunities }: Props) {
  const available = React.useMemo(
    () => communities.filter(community => community.privacy !== "private" || community.is_member === 1),
    [communities],
  );
  const [selectedCommunityId, setSelectedCommunityId] = React.useState("");
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    if (!available.some(community => community.id === selectedCommunityId)) {
      setSelectedCommunityId(available[0]?.id || "");
    }
  }, [available, selectedCommunityId]);

  const filtered = available.filter(community =>
    (community.name + " " + (community.topic || "") + " " + (community.description || ""))
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  const selected = available.find(community => community.id === selectedCommunityId);

  return (
    <section className="events-workspace" aria-labelledby="events-workspace-title">
      <header className="events-workspace-heading">
        <div>
          <span className="events-workspace-kicker">MEET PEOPLE · SHARE IDEAS · BUILD TOGETHER</span>
          <h2 id="events-workspace-title">Events</h2>
          <p>Discover meetups, workshops, AMAs and online gatherings hosted by your communities.</p>
        </div>
        <div className="events-workspace-count" aria-live="polite">
          <strong>{available.length}</strong>
          <span>communities with event spaces</span>
        </div>
      </header>

      {available.length > 0 ? (
        <div className="events-workspace-layout">
          <aside className="events-community-picker" aria-label="Choose a community">
            <label htmlFor="events-community-search">Find a community</label>
            <input
              id="events-community-search"
              type="search"
              value={search}
              onChange={event => setSearch(event.currentTarget.value)}
              placeholder="Search communities"
            />
            <div className="events-community-list" role="list">
              {filtered.map(community => (
                <button
                  type="button"
                  role="listitem"
                  key={community.id}
                  className={community.id === selectedCommunityId ? "selected" : ""}
                  aria-pressed={community.id === selectedCommunityId}
                  onClick={() => setSelectedCommunityId(community.id)}
                >
                  <span className="events-community-avatar">{community.name.slice(0, 1).toUpperCase()}</span>
                  <span className="events-community-copy">
                    <strong>{community.name}</strong>
                    <small>{community.topic || "Community"} · {Number(community.members || 0).toLocaleString()} members</small>
                  </span>
                  <span className="events-community-arrow" aria-hidden="true">›</span>
                </button>
              ))}
              {!filtered.length && <p className="events-workspace-empty">No communities match that search.</p>}
            </div>
          </aside>
          <div className="events-workspace-content">
            {selected ? (
              <>
                <header className="events-selected-community">
                  <div>
                    <span className="events-workspace-kicker">COMMUNITY CALENDAR</span>
                    <h3>{selected.name}</h3>
                    <p>{selected.description || "Events and gatherings from this community."}</p>
                  </div>
                  <span className="events-selected-topic">{selected.topic || "Community"}</span>
                </header>
                <CommunityEvents
                  apiBase={apiBase}
                  communityId={selected.id}
                  isMember={selected.is_member === 1}
                />
              </>
            ) : (
              <div className="events-workspace-empty">Choose a community to view its events.</div>
            )}
          </div>
        </div>
      ) : (
        <div className="events-workspace-empty-state">
          <span aria-hidden="true">▦</span>
          <h3>Your next gathering starts here.</h3>
          <p>Join a community to discover its events, workshops, AMAs and meetups. Private community events remain visible only to authorized members.</p>
          <button type="button" onClick={onBrowseCommunities}>Explore communities</button>
        </div>
      )}
    </section>
  );
}
