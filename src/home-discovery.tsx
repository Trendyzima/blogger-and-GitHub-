import React from "react";
import "./home-discovery.css";

type Props = { apiBase: string; signedIn: boolean; accountKey: string; followedTopics?: string[]; refreshKey?: number; onNavigate: (page: string, id?: string) => void };
type Person = { id: string; display_name: string; avatar_url?: string | null; username?: string | null; bio?: string | null; mutual_following?: number; shared_communities?: number; followers?: number; verified_at?: string };
type Page = { id: string; name: string; slug: string; description?: string; category?: string; followers?: number; owner_name?: string; is_following?: number | boolean };
type Community = { id: string; name: string; slug: string; description?: string; topic?: string; members?: number; posts?: number };
type Question = { id: string; title: string; body?: string; topics?: string; display_name?: string; answers?: number; upvotes?: number; trend_score?: number };
type Offer = { id: string; creator_id: string; title: string; description?: string; display_name?: string; username?: string; price_kes?: number; currency?: string };
type Publication = { id: string; body: string; created_at: string; display_name?: string; user_id?: string; page_id?: string; community_id?: string; source_name: string; source_topic?: string; source_followed?: number };

async function get<T>(base: string, path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(base + path, { credentials: "include", cache: "no-store", signal });
  if (!response.ok) throw new Error("Discovery source unavailable");
  return response.json() as Promise<T>;
}

function useNearViewport<T extends HTMLElement>(enabled: boolean) {
  const ref = React.useRef<T | null>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    if (!enabled) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); }
    }, { rootMargin: "520px 0px", threshold: 0.01 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);
  return [ref, near] as const;
}

export function HomeDiscovery({ apiBase, signedIn, accountKey, followedTopics = [], refreshKey = 0, onNavigate }: Props) {
  const [people, setPeople] = React.useState<Person[]>([]);
  const [pages, setPages] = React.useState<Page[]>([]);
  const [communities, setCommunities] = React.useState<Community[]>([]);
  const [questions, setQuestions] = React.useState<Question[]>([]);
  const [offers, setOffers] = React.useState<Offer[]>([]);
  const [publications, setPublications] = React.useState<Publication[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loadedAccountKey, setLoadedAccountKey] = React.useState("");
  const [questionsLoaded, setQuestionsLoaded] = React.useState(false);
  const [offersLoaded, setOffersLoaded] = React.useState(false);
  const [publicationsLoaded, setPublicationsLoaded] = React.useState(false);
  const [discoveryFilter, setDiscoveryFilter] = React.useState<"all" | "people" | "communities" | "questions" | "creators" | "publishers">("all");
  const [questionsRef, questionsNear] = useNearViewport<HTMLDivElement>(loaded);
  const [offersRef, offersNear] = useNearViewport<HTMLDivElement>(loaded);
  const [publicationsRef, publicationsNear] = useNearViewport<HTMLDivElement>(loaded);

  React.useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const accountChanged = loadedAccountKey !== accountKey;
    if (accountChanged) {
      setLoaded(false); setLoadedAccountKey("");
      setPeople([]); setPages([]); setCommunities([]); setQuestions([]); setOffers([]); setPublications([]);
    }
    // Refresh lazy modules in the background without blanking already visible cards.
    setQuestionsLoaded(false); setOffersLoaded(false); setPublicationsLoaded(false);
    const safeGet = async <T,>(path: string): Promise<T | null> => {
      try { return await get<T>(apiBase, path, signal); } catch { return null; }
    };
    const loadCore = async () => {
      // These discovery sources are independent. Load them together so one slow
      // endpoint cannot serialize the entire Home discovery experience.
      const [peopleData, pagesData, communitiesData] = await Promise.all([
        safeGet<{ suggestions?: Person[] }>("/api/members/suggested"),
        safeGet<{ pages?: Page[] }>("/api/pages"),
        safeGet<{ recommendedCommunities?: Community[]; trendingQuestions?: Question[] }>("/api/communities/discovery")
      ]);
      if (signal.aborted) return;
      if (peopleData) setPeople(Array.isArray(peopleData.suggestions) ? peopleData.suggestions : []);
      if (pagesData) setPages(Array.isArray(pagesData.pages) ? pagesData.pages : []);
      if (communitiesData) {
        setCommunities(Array.isArray(communitiesData.recommendedCommunities) ? communitiesData.recommendedCommunities : []);
        setQuestions(Array.isArray(communitiesData.trendingQuestions) ? communitiesData.trendingQuestions : []);
      }
      setLoadedAccountKey(accountKey); setLoaded(true);
    };
    void loadCore();
    return () => controller.abort();
  }, [apiBase, signedIn, accountKey, refreshKey]);

  React.useEffect(() => {
    if (!loaded || !questionsNear || questionsLoaded) return;
    const controller = new AbortController();
    void get<{ questions?: Question[] }>(apiBase, "/api/questions?sort=popular&limit=12", controller.signal)
      .then(data => { if (!controller.signal.aborted) setQuestions(current => Array.from(new Map([...current, ...(Array.isArray(data.questions) ? data.questions : [])].map(item => [item.id, item])).values())); })
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setQuestionsLoaded(true); });
    return () => controller.abort();
  }, [apiBase, loaded, questionsNear, questionsLoaded, accountKey, refreshKey]);

  React.useEffect(() => {
    if (!loaded || !offersNear || offersLoaded) return;
    const controller = new AbortController();
    void get<{ offers?: Offer[] }>(apiBase, "/api/creator/offers", controller.signal)
      .then(data => { if (!controller.signal.aborted) setOffers(Array.isArray(data.offers) ? data.offers : []); })
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setOffersLoaded(true); });
    return () => controller.abort();
  }, [apiBase, loaded, offersNear, offersLoaded, accountKey, refreshKey]);

  React.useEffect(() => {
    if (!loaded || !publicationsNear || publicationsLoaded) return;
    const controller = new AbortController();
    const orderedPages = [...pages].sort((a, b) => Number(Boolean(b.is_following)) - Number(Boolean(a.is_following)) || Number(b.followers || 0) - Number(a.followers || 0)).slice(0, 3);
    const orderedCommunities = [...communities].slice(0, 2);
    const publicationJobs: Array<Promise<Publication[]>> = [
      ...orderedPages.map(async page => {
        const response = await get<{ posts?: Array<Omit<Publication, "source_name">> }>(apiBase, "/api/pages/posts?pageId=" + encodeURIComponent(page.id), controller.signal);
        return (response.posts || []).slice(0, 3).map(post => ({
          ...post,
          source_name: page.name,
          page_id: page.id,
          source_topic: page.category || "",
          source_followed: Number(Boolean(page.is_following))
        } as Publication));
      }),
      ...orderedCommunities.map(async community => {
        const response = await get<{ posts?: Array<Omit<Publication, "source_name">> }>(apiBase, "/api/communities/posts?communityId=" + encodeURIComponent(community.id), controller.signal);
        return (response.posts || []).slice(0, 2).map(post => ({
          ...post,
          source_name: community.name,
          community_id: community.id,
          source_topic: community.topic || "",
          source_followed: 0
        } as Publication));
      })
    ];
    void Promise.allSettled(publicationJobs).then(results => {
      if (controller.signal.aborted) return;
      const allPublications = results.flatMap(result => result.status === "fulfilled" && Array.isArray(result.value) ? result.value : []).slice(0, 15);
      setPublications(current => allPublications.length ? allPublications : current);
    }).catch(() => undefined).finally(() => {
      if (!controller.signal.aborted) setPublicationsLoaded(true);
    });
    return () => controller.abort();
  }, [apiBase, loaded, publicationsNear, publicationsLoaded, pages, communities, accountKey, refreshKey]);


  const normalizeDiscoveryText = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const topicTerms = Array.from(new Set(followedTopics.map(normalizeDiscoveryText).filter(Boolean)));
  const topicScore = (value: string) => {
    const normalized = " " + normalizeDiscoveryText(value) + " ";
    return topicTerms.reduce((score, topic) => score + (normalized.includes(" " + topic + " ") ? 1 : 0), 0);
  };
  const uniqueQuestions = Array.from(new Map(questions.map(q => [q.id, q])).values()).sort((a, b) =>
    topicScore([b.title, b.body || "", b.topics || ""].join(" ")) - topicScore([a.title, a.body || "", a.topics || ""].join(" ")) ||
    Number(b.trend_score || 0) - Number(a.trend_score || 0) || Number(b.answers || 0) - Number(a.answers || 0)
  ).slice(0, 4);
  const visiblePages = [...pages].sort((a, b) =>
    Number(Boolean(b.is_following)) - Number(Boolean(a.is_following)) ||
    topicScore([b.name, b.category || "", b.description || ""].join(" ")) - topicScore([a.name, a.category || "", a.description || ""].join(" ")) ||
    Number(b.followers || 0) - Number(a.followers || 0)
  ).slice(0, 4);
  const visiblePeople = [...people].sort((a, b) =>
    (Number(b.mutual_following || 0) * 3 + Number(b.shared_communities || 0) * 2 + topicScore([b.display_name, b.bio || ""].join(" "))) -
    (Number(a.mutual_following || 0) * 3 + Number(a.shared_communities || 0) * 2 + topicScore([a.display_name, a.bio || ""].join(" "))) ||
    Number(b.followers || 0) - Number(a.followers || 0)
  ).slice(0, 5);
  const visibleCommunities = [...communities].sort((a, b) =>
    topicScore([b.name, b.topic || "", b.description || ""].join(" ")) - topicScore([a.name, a.topic || "", a.description || ""].join(" ")) ||
    Number(b.members || 0) - Number(a.members || 0)
  ).slice(0, 4);
  const visibleOffers = offers.slice(0, 3);
  const visiblePublications = [...publications].sort((a, b) =>
    (Number(b.source_followed || 0) * 4 + topicScore([b.source_topic || "", b.body].join(" "))) -
    (Number(a.source_followed || 0) * 4 + topicScore([a.source_topic || "", a.body].join(" "))) ||
    Date.parse(b.created_at || "") - Date.parse(a.created_at || "")
  ).slice(0, 8);
  if (!loaded || loadedAccountKey !== accountKey) return null;

  return <section className="home-discovery" aria-label="Discover across Testagram" data-testid="home-discovery">
    <header className="home-discovery-heading"><div><span>BEYOND YOUR TIMELINE</span><h2>Discover across Testagram</h2><p>Fresh people, conversations, communities and creators from across the platform.</p></div><button type="button" onClick={() => onNavigate("explore")}>Explore everything <span aria-hidden="true">→</span></button></header>

    <section className="home-discovery-studio" aria-label="Ways to explore Testagram">
      <div className="home-discovery-studio-copy"><span>YOUR NEXT GOOD DISCOVERY</span><h3>There’s more than one way to find your people.</h3><p>Follow a curiosity, join a conversation, or discover a creator. Your home gets more interesting as your world grows.</p></div>
      <div className="home-discovery-paths">
        <button type="button" className="home-discovery-path path-explore" onClick={() => onNavigate("explore")}><span aria-hidden="true">✦</span><b>Explore the unexpected</b><small>Fresh topics, voices and ideas</small><i>Open Explore →</i></button>
        <button type="button" className="home-discovery-path path-community" onClick={() => onNavigate("communities")}><span aria-hidden="true">◉</span><b>Find your corner</b><small>Communities built around what you love</small><i>Meet your community →</i></button>
        <button type="button" className="home-discovery-path path-questions" onClick={() => onNavigate("questions")}><span aria-hidden="true">?</span><b>Share what you know</b><small>Ask, answer and learn together</small><i>Join a conversation →</i></button>
        <button type="button" className="home-discovery-path path-media" onClick={() => onNavigate("videos")}><span aria-hidden="true">▷</span><b>Watch something fresh</b><small>Video moments from the community</small><i>Explore videos →</i></button>
        <button type="button" className="home-discovery-path path-market" onClick={() => onNavigate("marketplace")}><span aria-hidden="true">◇</span><b>Discover something useful</b><small>Products and services from creators</small><i>Visit Marketplace →</i></button>
        <button type="button" className="home-discovery-path path-create" onClick={() => onNavigate("create")}><span aria-hidden="true">＋</span><b>Make the first move</b><small>Your story could start a great thread</small><i>Create a post →</i></button>
      </div>
    </section>
    <section className="home-discovery-rhythm" aria-label="A simple way to get more from Testagram">
      <div><span>MAKE IT YOURS</span><h3>A little more signal. A lot less sameness.</h3><p>Build a timeline with different voices and formats. Follow people, save useful posts, and tune recommendations as your interests change.</p></div>
      <div className="home-discovery-rhythm-actions"><button type="button" onClick={() => onNavigate("people")}>Find people <span>↗</span></button><button type="button" onClick={() => onNavigate("feeds")}>Build a custom feed <span>↗</span></button><button type="button" onClick={() => onNavigate("trending")}>See what’s moving <span>↗</span></button><button type="button" onClick={() => onNavigate("curation")}>Starter packs <span>↗</span></button></div>
    </section>
    <nav className="home-discovery-filters" aria-label="Filter discovery modules">
      {([
        ["all", "Everything"],
        ["people", "People"],
        ["communities", "Communities"],
        ["questions", "Questions"],
        ["creators", "Creators"],
        ["publishers", "Pages & publishers"]
      ] as const).map(([id, label]) => <button key={id} type="button" className={discoveryFilter === id ? "active" : ""} aria-pressed={discoveryFilter === id} onClick={() => setDiscoveryFilter(id)}>{label}</button>)}
    </nav>
    <div className="home-discovery-grid">
      {(discoveryFilter === "all" || discoveryFilter === "people") && !!visiblePeople.length && <section className="home-discovery-module"><header><div><span>PEOPLE</span><h3>Creators to know</h3></div><button onClick={() => onNavigate("people")}>See all →</button></header><div className="home-discovery-people">{visiblePeople.map(person => <button className="home-discovery-person" key={person.id} onClick={() => onNavigate("profile", person.id)}><span className="home-discovery-avatar">{person.avatar_url ? <img src={person.avatar_url} alt="" loading="lazy"/> : (person.display_name || "?").slice(0,1).toUpperCase()}</span><span><b>{person.display_name}</b><small>{person.username ? "@" + person.username : `${person.followers || 0} followers`}</small>{person.mutual_following ? <small>{person.mutual_following} mutual connections</small> : null}</span><i>＋</i></button>)}</div></section>}
      {(discoveryFilter === "all" || discoveryFilter === "publishers") && !!visiblePages.length && <section className="home-discovery-module"><header><div><span>PAGES</span><h3>Brands & publications</h3></div><button onClick={() => onNavigate("pages")}>See all →</button></header>{visiblePages.map(page => <button className="home-discovery-row" key={page.id} onClick={() => onNavigate("pages", page.slug)}><span className="home-discovery-symbol">▣</span><span><b>{page.name}</b><small>{page.category || "Public Page"} · {page.followers || 0} followers</small><small>{page.description || "Publishing updates and stories"}</small></span><i>↗</i></button>)}</section>}
      {(discoveryFilter === "all" || discoveryFilter === "communities") && !!visibleCommunities.length && <section className="home-discovery-module"><header><div><span>COMMUNITIES</span><h3>Conversations to join</h3></div><button onClick={() => onNavigate("communities")}>See all →</button></header>{visibleCommunities.map(community => <button className="home-discovery-row" key={community.id} onClick={() => onNavigate("communities", community.id)}><span className="home-discovery-symbol">◉</span><span><b>{community.name}</b><small>{community.topic || "Community"} · {community.members || 0} members</small><small>{community.posts || 0} discussions</small></span><i>↗</i></button>)}</section>}
      <div ref={questionsRef} className="home-discovery-load-sentinel" aria-hidden="true"/>
      {(discoveryFilter === "all" || discoveryFilter === "questions") && !!uniqueQuestions.length && <section className="home-discovery-module"><header><div><span>QUESTIONS</span><h3>Worth answering</h3></div><button onClick={() => onNavigate("questions")}>See all →</button></header>{uniqueQuestions.map(question => <button className="home-discovery-row" key={question.id} onClick={() => onNavigate("questions", question.id)}><span className="home-discovery-symbol">?</span><span><b>{question.title}</b><small>{question.answers || 0} answers · {question.upvotes || 0} helpful votes</small></span><i>↗</i></button>)}</section>}
      <div ref={offersRef} className="home-discovery-load-sentinel" aria-hidden="true"/>
      {(discoveryFilter === "all" || discoveryFilter === "creators") && !!visibleOffers.length && <section className="home-discovery-module"><header><div><span>CREATOR ECONOMY</span><h3>Creator offerings</h3></div><button onClick={() => onNavigate("monetization")}>See all →</button></header>{visibleOffers.map(offer => <button className="home-discovery-row" key={offer.id} onClick={() => onNavigate("profile", offer.creator_id)}><span className="home-discovery-symbol">✦</span><span><b>{offer.title}</b><small>By {offer.display_name || offer.username || "Testagram creator"}</small><small>{offer.description || "Explore this creator's offering"}</small></span><i>↗</i></button>)}</section>}
    </div>
    <div ref={publicationsRef} className="home-discovery-load-sentinel" aria-hidden="true"/>
    {(discoveryFilter === "all" || discoveryFilter === "publishers") && !!publications.length && <section className="home-discovery-publications"><header><div><span>LIVE FROM ACROSS TESTAGRAM</span><h3>Pages & community conversations</h3></div><button type="button" onClick={() => onNavigate("pages")}>Browse publishers →</button></header><div>{visiblePublications.map(post => <article key={(post.page_id || post.community_id || post.source_name) + ":" + post.id}><div><b>{post.source_name}</b><small>{post.display_name || "Community member"} · {post.created_at ? new Date(post.created_at).toLocaleDateString() : "Recently"}</small></div><p>{post.body}</p><button type="button" onClick={() => onNavigate(post.page_id ? "pages" : "communities", post.page_id || post.community_id)}>Open discussion →</button></article>)}</div></section>}
  </section>;
}
