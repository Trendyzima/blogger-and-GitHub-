# Testagram page experience inventory and upgrade roadmap

**Repository:** `Trendyzima/blogger-and-GitHub-` (authoritative production frontend)  
**Application model:** one React single-page application using hash navigation in `src/main.tsx`. These are application routes, not 26 independent deployable websites.

## Route inventory

The following route identifiers are registered in the `AppPage` type and accepted by `pageFromHash()` in `src/main.tsx`.

| Route | Page | Current implementation area | Upgrade focus |
|---|---|---|---|
| `home` | Home feed | `src/main.tsx`, `src/home-discovery.tsx`, `src/community-intelligence.ts` | Personalized feed, community pulse, creator discovery, stories, topic controls |
| `videos` | Videos | `src/main.tsx`, `src/video-experience.css` | For you / Following / Latest, topic discovery, immersive player, creator actions |
| `video-history` | Watch history | `src/main.tsx`, `src/video-experience.css` | Search, replay sorting, privacy controls, continue watching, history management |
| `profile` | Profile / Profile studio | `src/main.tsx`, `src/member-pages.tsx`, `src/page-studio.tsx` | Creator identity, portfolio, featured work, followers, media, links and analytics |
| `people` | People directory | `src/member-pages.tsx`, `src/main.tsx` | Suggested creators, mutual connections, search, starter packs |
| `explore` | Explore | `src/explore-studio.tsx`, `src/main.tsx` | Editorial discovery mosaic, custom feeds, topics, people and communities |
| `search` | Unified search | `src/main.tsx`, `src/discovery-panel.tsx` | Search people, posts, videos, hashtags, communities and marketplace |
| `trending` | Trending | `src/trending-discovery.tsx`, `src/trending-velocity.ts` | Trend context, velocity, local/global views, conversation entry points |
| `hashtags` | Hashtag discovery | `src/hashtag-discovery.tsx` | Related tags, topic follows, conversation quality, local topic context |
| `posts` | Posts archive | `src/main.tsx` | Rich media cards, sorting, filtering, saved and followed views |
| `post` | Post detail | `src/product-experience.tsx`, `src/main.tsx` | Thread reading, quote context, replies, share and moderation |
| `mentions` | Mentions | `src/main.tsx`, `src/notification-center.tsx` | Grouped activity, reply context and quick response |
| `saved` | Saved posts | `src/main.tsx` | Collections, saved videos, search and organization |
| `media` | Photos and media | `src/main.tsx` | Responsive gallery, media filters and creator portfolio navigation |
| `notifications` | Notifications | `src/notification-center.tsx` | Grouping, priority, filters, read state and notification preferences |
| `messages` | Direct messages | `src/direct-messages.tsx` | Inbox, unread states, conversation search, media and safe messaging |
| `communities` | Communities | `src/main.tsx`, `src/community-events.tsx`, `src/community-intelligence.ts` | Community home, roles, discussions, governance and member discovery |
| `events` | Community events workspace | `src/events-workspace.tsx`, `src/community-events.tsx` | Cross-community event discovery, community selection, RSVP and event hosting using the existing community event API |
| `pages` | Community Pages | `src/page-experience.tsx`, `src/page-studio.tsx` | Page branding, publishing, team, followers and insights |
| `questions` | Ask / Questions and Answers | `src/main.tsx` | Quora-inspired topic discovery, question feeds, answer quality, citations, accepted answers and expertise |
| `moderation` | Moderation | `src/main.tsx`, community governance modules | Reports, queues, appeals, safety controls and moderator workflows |
| `marketplace` | Marketplace | `src/marketplace.tsx` | Product discovery, seller profiles, trust, orders and social commerce |
| `monetization` | Creator Studio | `src/monetization.tsx`, `src/page-studio.tsx` | Earnings, memberships, offers, analytics and creator tools |
| `feeds` | Custom feeds | `src/curation.tsx`, `src/main.tsx` | User-controlled algorithms, feed builder, include/exclude topics |
| `curation` | Lists and starter packs | `src/curation.tsx` | X-inspired people lists, Bluesky-inspired starter packs, curated creator collections and shareable discovery |
| `settings` | Settings | `src/main.tsx` | Privacy, accessibility, notification, media and account controls |
| `about` | About Testagram | `src/main.tsx` | Platform story, federation transparency, help and trust |

There are 31 distinct registered route identifiers. The inventory deliberately distinguishes the single `profile` route's own-profile studio, Blogger-connected creator profile and member-profile view, rather than counting them as separate hash routes.

## Current implementation slice

### Video experience
- Added For you, Following and Latest video modes.
- Added topic chips derived from labels on the available video posts.
- Added Watch history and Create video entry points.
- Following mode filters to creators already followed; an empty state directs people to creator discovery.
- Preserved the existing vertical snap player, intersection-gated autoplay, visibility pause, reduced-motion handling, engagement actions and watch-history recording.

### Creator and member profiles
- Refined the Blogger-connected creator profile cover, identity, follow action, social proof, featured work and portfolio.
- Refined the signed-in Profile Studio preview and editing cards.
- Refined the member profile cover, identity, follow/message actions, statistics, tabs, archive controls and media grid.
- Preserved existing Blogger identity, member IDs, profile APIs, privacy and follow state.

## Product research translated into Testagram patterns

- **Facebook:** full-screen video discovery, Reels distribution across feed/groups/events, local discovery, creator insights and recommendations. Testagram application: a unified video surface connected to creators, communities and events.
- **X:** separate For You and Following timelines, media timelines on profiles, autoplay preferences, bookmarks and live audio spaces. Testagram application: user-controlled feed modes, creator media archives, bookmarks and accessible playback preferences.
- **Bluesky:** algorithm choice through custom feeds, starter packs and composable moderation. Testagram application: discoverable custom feeds, curated creator/topic packs, and explicit moderation/filter controls.
- **Elk:** clean federated timelines, grouped notifications, multiple-account ergonomics and familiar follow/boost/bookmark actions. Testagram application: clearer federation-aware timelines, grouped activity and accessible account controls.

These are product patterns to learn from, not a request to copy proprietary layouts, assets, logos or code. Testagram's brand, routes, backend and ActivityPub interoperability remain its own.

## Remaining page-by-page work

1. **Video and creator profiles** — finish the player, creator follow-through, media archive, profile navigation, mobile/desktop polish and regression coverage.
2. **Explore, Search, Trending and Hashtags** — build one connected discovery system with reusable filters, custom feeds, topic context and clear relevance explanations.
3. **Home, Posts, Post detail, Saved and Media** — unify feed cards, thread interactions, saved collections and media browsing.
4. **Communities, Pages, Questions and Moderation** — consistent community dashboards, events, governance, expertise and safety workflows.
5. **Messages, Notifications and Mentions** — grouped inboxes, priority, unread controls and reliable real-time interaction.
6. **Marketplace and Creator Studio** — seller trust, product storytelling, creator analytics and monetization workflows.
7. **Feeds, Curation, Settings and About** — user control, shareable collections, privacy/accessibility preferences and platform transparency.

## Guardrails

- Keep `Trendyzima/blogger-and-GitHub-` as the production source of truth.
- Preserve existing Blogger publishing, ActivityPub federation, backend APIs, social graph, commerce and notifications.
- No replacement app, parallel backend, unapproved database or domain/DNS changes.
- Build, integrate, run relevant regression tests, fix failures and verify the deployed result.
- Treat visual completion and operational correctness as separate acceptance criteria.


## Competitive capability integration (December 2026)

- Mastodon-compatible hashtag discovery is now part of outbound ActivityPub Note serialization: Blogger post labels and authored hashtags become bounded, normalized ActivityStreams `Hashtag` tags. The federation package validates inbound tag shape, HTTPS hrefs, maximum count, syntax and duplicate names.
- This protocol support does not create a second hashtag graph: Testagram's main Worker remains the owner of followed topics, mute preferences, ranking and D1 persistence.
- Search and discovery must continue to use the existing unified search and topic-follow APIs; remote protocol tags are untrusted input and do not bypass moderation or visibility checks.


## Inspiration-to-screen mapping

| Inspiration | Product pattern retained | Blueski/Testagram screen and ownership |
|---|---|---|
| X | Home timeline, Lists, search, alerts, profiles and conversation context | Home, Search, Notifications, Profile, Lists & Starter Packs; existing Main Worker records remain authoritative. |
| Mastodon | Local/federated timelines, moderation and account-aware discovery | Federation-aware feeds, moderation and community controls; the existing federation package remains the protocol boundary. |
| Bluesky | Custom feeds, feed discovery, starter packs and user-controlled algorithms | Explore, Custom Feeds, Lists & Starter Packs and feed controls; no second ranking or curation data store. |
| Quora | Topic following, question discovery, answers, citations and accepted answers | Ask workspace and topic/question screens; the native app now uses the canonical Main question/answer API. |
| Instagram | Stories, creator profiles, media galleries and direct conversations | Existing Stories strip/viewer, Profile, Media and Messages screens; no duplicate Stories destination is introduced. |
| TikTok | Immersive vertical video, creator actions and mixed-media discovery | Existing Reels/Video experience with For You, Following and Latest; short video remains naturally interleaved in eligible feeds. |
| Facebook | Groups, community roles, events and local discovery | Communities plus the new dedicated cross-community Events workspace, reusing the existing event API and membership checks. |
| Threads | Text-first conversations and readable reply context | Existing post/thread detail and reply-tree components; no parallel thread data model is added. |
| Elk | Clean federated timelines, familiar follow/boost/bookmark actions and grouped activity | Federation-aware timelines, notifications and account controls; Elk is treated as a Mastodon client inspiration, not a separate platform dependency. |

The rule is to reuse a working service and give it a clearer screen when a destination is missing. Do not clone an existing feature under a new name. The desktop rail remains intentionally compact; the complete screen directory stays available through the accessible workspace drawer.
