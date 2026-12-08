import React from "react";
import "./home-discovery.css";

type Props = { apiBase: string; signedIn: boolean; accountKey: string; followedTopics?: string[]; onNavigate: (page: string, id?: string) => void };
type Person = { id: string; display_name: string; avatar_url?: string | null; username?: string | null; bio?: string | null; mutual_following?: number; shared_communities?: number; followers?: number; verified_at?: string };
type Page = { id: string; name: string; slug: string; description?: string; category?: string; followers?: number; owner_name?: string; is_following?: number | boolean };
type Community = { id: string; name: string; slug: string; description?: string; topic?: string; members?: number; posts?: number };
type Question = { id: string; title: string; body?: string; topics?: string; display_name?: string; answers?: number; upvotes?: number; trend_score?: number };
type Offer = { id: string; creator_id: string; title: string; description?: string; display_name?: string; username?: string; price_kes?: number; currency?: string };
type Publication = { id: string; body: string; created_at: string; display_name?: string; user_id?: string; page_id?: string; community_id?: string; source_name: string; source_topic?: string; source_followed?: number };

async function get<T>(base: string, path: string): Promise<T> {
  const response = await fetch(base + path, { credentials: "include", cache: "no-store" });
  if (!response.ok) throw new Error("Discovery source unavailable");
  return response.json() as Promise<T>;
}

export function HomeDiscovery({ apiBase, signedIn, accountKey, followedTopics = [], onNavigate }: Props) {
  const [people, setPeople] = React.useState<Person[]>([]);
  const [pages, setPages] = React.useState<Page[]>([]);
  const [communities, setCommunities] = React.useState<Community[]>([]);
  const [questions, setQuestions] = React.useState<Question[]>([]);
  const [offers, setOffers] = React.useState<Offer[]>([]);
  const [publications, setPublications] = React.useState<Publication[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loadedAccountKey, setLoadedAccountKey] = React.useState("");

  React.useEffect(() => {
    let active = true;
    setLoaded(false);
    const loadDiscovery = async () => {
      const [peopleResult, pagesResult, communitiesResult, questionsResult, offersResult] = await Promise.allSettled([
        get<{ suggestions?: Person[] }>(apiBase, "/api/members/suggested"),
        get<{ pages?: Page[] }>(apiBase, "/api/pages"),
        get<{ recommendedCommunities?: Community[]; trendingQuestions?: Question[] }>(apiBase, "/api/communities/discovery"),
        get<{ questions?: Question[] }>(apiBase, "/api/questions?sort=popular&limit=12"),
        get<{ offers?: Offer[] }>(apiBase, "/api/creator/offers"),
      ]);
      const peopleData = peopleResult.status === "fulfilled" ? peopleResult.value : { suggestions: [] as Person[] };
      const pagesData = pagesResult.status === "fulfilled" ? pagesResult.value : { pages: [] as Page[] };
      const communitiesData = communitiesResult.status === "fulfilled" ? communitiesResult.value : { recommendedCommunities: [] as Community[], trendingQuestions: [] as Question[] };
      const questionsData = questionsResult.status === "fulfilled" ? questionsResult.value : { questions: [] as Question[] };
      const offersData = offersResult.status === "fulfilled" ? offersResult.value : { offers: [] as Offer[] };
      const pageList = pagesData.pages || [];
      const communityList = communitiesData.recommendedCommunities || [];
      if (active) {
        setPeople(peopleData.suggestions || []);
        setPages(pageList);
        setCommunities(communityList);
        const mergedQuestions = [...(communitiesData.trendingQuestions || []), ...(questionsData.questions || [])];
        setQuestions(Array.from(new Map(mergedQuestions.map(question => [question.id, question])).values()));
        setOffers(offersData.offers || []);
      }
      const orderedPages = [...pageList].sort((a, b) => Number(Boolean(b.is_following)) - Number(Boolean(a.is_following)) || Number(b.followers || 0) - Number(a.followers || 0)).slice(0, 6);
      const orderedCommunities = [...communityList].slice(0, 4);
      const publicationJobs: Array<Promise<Publication[]>> = [
        ...orderedPages.map(async page => {
          const response = await get<{ posts?: Array<Omit<Publication, "source_name">> }>(apiBase, "/api/pages/posts?pageId=" + encodeURIComponent(page.id));
          return (response.posts || []).slice(0, 3).map(post => ({ ...post, source_name: page.name, page_id: page.id, source_topic: page.category || "", source_followed: Number(Boolean(page.is_following)) } as Publication));
        }),
        ...orderedCommunities.map(async community => {
          const response = await get<{ posts?: Array<Omit<Publication, "source_name">> }>(apiBase, "/api/communities/posts?communityId=" + encodeURIComponent(community.id));
          return (response.posts || []).slice(0, 2).map(post => ({ ...post, source_name: community.name, community_id: community.id, source_topic: community.topic || "", source_followed: 0 } as Publication));
        }),
      ];
      const publicationResults = await Promise.allSettled(publicationJobs);
      const allPublications: Publication[] = publicationResults.flatMap(result => result.status === "fulfilled" ? result.value : []).slice(0, 30);
      if (active) setPublications(allPublications);
    };
    void loadDiscovery().catch(() => undefined).finally(() => { if (active) { setLoadedAccountKey(accountKey); setLoaded(true); } });
    return () => { active = false; };
  }, [apiBase, signedIn, accountKey]);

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
  const visiblePeople = people.slice(0, 5);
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
    {!!publications.length && <section className="home-discovery-publications"><header><div><span>LIVE FROM ACROSS TESTAGRAM</span><h3>Pages & community conversations</h3></div><button type="button" onClick={() => onNavigate("pages")}>Browse publishers →</button></header><div>{visiblePublications.map(post => <article key={(post.page_id || post.community_id || post.source_name) + ":" + post.id}><div><b>{post.source_name}</b><small>{post.display_name || "Community member"} · {post.created_at ? new Date(post.created_at).toLocaleDateString() : "Recently"}</small></div><p>{post.body}</p><button type="button" onClick={() => onNavigate(post.page_id ? "pages" : "communities", post.page_id || post.community_id)}>Open discussion →</button></article>)}</div></section>}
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
      <div className="home-discovery-rhythm-actions"><button type="button" onClick={() => onNavigate("people")}>Find people <span>↗</span></button><button type="button" onClick={() => onNavigate("feeds")}>Build a custom feed <span>↗</span></button><button type="button" onClick={() => onNavigate("trending")}>See what’s moving <span>↗</span></button></div>
    </section>
    <div className="home-discovery-grid">
      {!!visiblePeople.length && <section className="home-discovery-module"><header><div><span>PEOPLE</span><h3>Creators to know</h3></div><button onClick={() => onNavigate("people")}>See all →</button></header><div className="home-discovery-people">{visiblePeople.map(person => <button className="home-discovery-person" key={person.id} onClick={() => onNavigate("profile", person.id)}><span className="home-discovery-avatar">{person.avatar_url ? <img src={person.avatar_url} alt="" loading="lazy"/> : (person.display_name || "?").slice(0,1).toUpperCase()}</span><span><b>{person.display_name}</b><small>{person.username ? "@" + person.username : `${person.followers || 0} followers`}</small>{person.mutual_following ? <small>{person.mutual_following} mutual connections</small> : null}</span><i>＋</i></button>)}</div></section>}
      {!!visiblePages.length && <section className="home-discovery-module"><header><div><span>PAGES</span><h3>Brands & publications</h3></div><button onClick={() => onNavigate("pages")}>See all →</button></header>{visiblePages.map(page => <button className="home-discovery-row" key={page.id} onClick={() => onNavigate("pages", page.slug)}><span className="home-discovery-symbol">▣</span><span><b>{page.name}</b><small>{page.category || "Public Page"} · {page.followers || 0} followers</small><small>{page.description || "Publishing updates and stories"}</small></span><i>↗</i></button>)}</section>}
      {!!visibleCommunities.length && <section className="home-discovery-module"><header><div><span>COMMUNITIES</span><h3>Conversations to join</h3></div><button onClick={() => onNavigate("communities")}>See all →</button></header>{visibleCommunities.map(community => <button className="home-discovery-row" key={community.id} onClick={() => onNavigate("communities", community.id)}><span className="home-discovery-symbol">◉</span><span><b>{community.name}</b><small>{community.topic || "Community"} · {community.members || 0} members</small><small>{community.posts || 0} discussions</small></span><i>↗</i></button>)}</section>}
      {!!uniqueQuestions.length && <section className="home-discovery-module"><header><div><span>QUESTIONS</span><h3>Worth answering</h3></div><button onClick={() => onNavigate("questions")}>See all →</button></header>{uniqueQuestions.map(question => <button className="home-discovery-row" key={question.id} onClick={() => onNavigate("questions", question.id)}><span className="home-discovery-symbol">?</span><span><b>{question.title}</b><small>{question.answers || 0} answers · {question.upvotes || 0} helpful votes</small></span><i>↗</i></button>)}</section>}
      {!!visibleOffers.length && <section className="home-discovery-module"><header><div><span>CREATOR ECONOMY</span><h3>Creator offerings</h3></div><button onClick={() => onNavigate("monetization")}>See all →</button></header>{visibleOffers.map(offer => <button className="home-discovery-row" key={offer.id} onClick={() => onNavigate("profile", offer.creator_id)}><span className="home-discovery-symbol">✦</span><span><b>{offer.title}</b><small>By {offer.display_name || offer.username || "Testagram creator"}</small><small>{offer.description || "Explore this creator's offering"}</small></span><i>↗</i></button>)}</section>}
    </div>
  </section>;
}
