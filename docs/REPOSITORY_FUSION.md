# Testagram three-repository fusion contract

## Single production authority

`Trendyzima/blogger-and-GitHub-` is the only production application and runtime. It owns the web application, Worker routes, D1 schema and migrations, member identities, social graph, moderation, conversation records, Blogger integration, canonical media references, and production deployment for `testagram.site` and `www.testagram.site`.

## Protocol library

`Trendyzima/federation` is a reusable ActivityPub protocol package and conformance suite. The main application pins it to an immutable commit in both `package.json` and its CI checkout. CI tests the checked-out package before building the Worker. The current protocol pin is `26b2374ccf66b022278a901ee5903c8245cb1e07`, the merged production actor/WebFinger origin and RFC9421 empty-query canonicalization plus explicit same-origin `actorUrl` builder support. The Worker supplies its stored `/ap/actors/{userId}` URL directly to Actor, Note, Create and Follow serializers; it does not repair identity after serialization. Keep it immutable until a deliberate dependency update passes the complete runtime and conformance suites. It must never become a second Worker, API, database, VPS service, identity provider, or media store.

## Automation and contract guard

`Trendyzima/actions-rank` is a GitHub-Actions-only contract and validation companion. It checks out the authoritative application read-only and verifies its scheduled editorial, discovery, health and intelligence integration. The main application's CI checks out the immutable Actions Rank contract revision `fe6b280da26078ccaf6594ab7e7b29057f75393f` and asserts its ownership boundaries, including the shared Blogger media orchestrator used by profile avatars, post composition and threaded replies, Blogger-native video publishing as the primary composer path, optional member-owned YouTube resumable uploads, and both native players. Its current immutable v84 contract pin is `a821e573ae83bbbf5383cdd2ecebed6dbd83fd63`, and it must validate the same Federation protocol commit as the application runtime. It must not host a second publisher, runtime, API, database, or production credentials.

## Data and event flow

1. Blogger remains the canonical origin for published blog posts and binary media.
2. The main Testagram Worker validates ownership, visibility, publication state and explicit federation consent.
3. D1 stores Testagram-owned identity references, social relationships, conversation mappings, moderation state, durable delivery jobs and media metadata.
4. The pinned federation package builds and validates protocol activities; the main Worker signs, persists, routes and delivers them.
5. GitHub Actions runs approved editorial scheduling and read-only operational intelligence. It never accesses private member data or writes directly to D1.
6. The web client uses the main Testagram APIs; clients do not connect directly to the protocol package or Actions Rank.

## Cross-repository release gate

The main CI checks out both companion repositories at reviewed immutable commits, validates ownership and pin consistency, runs federation conformance tests, runs Testagram's federation identity/security/delivery/conversation tests, typechecks, builds, and validates the D1 schema. Actions Rank independently verifies the public main-branch runtime contract. A successful standalone repository build is not proof of cross-repository compatibility.

## Operational safety

No production deployment, DNS change, secret rotation, or broad federation activation is implied by a passing CI run. Those require their own explicit production checks. Blogger remains binary media authority; D1 stores metadata only. No R2 media migration or competing database is introduced.


## Unified all-user feature directory (Actions Rank contract v47)

The main Testagram frontend now renders the complete feature directory from one typed registry in both the desktop left rail and navigation drawer. The same route handler serves both surfaces; the compact mobile bar is a quick-access strip that opens the same directory. Public For You ranking is available to anonymous visitors, while follows, saved items, watch history and explicit preference feedback are optional account-level signals. The regression suite checks the shared navigation and public visitor ranking. Moderation remains role-gated and private content remains protected. Actions Rank v47 verifies these requirements as a read-only companion; the main Testagram repository remains the sole production runtime.

## X.com-first frontend and deep-link integration (Actions Rank v47)

Testagram's primary product reference is X.com: Home is a conversation-first timeline with a prominent composer, For You and Following controls, compact public posts and the full reply/repost/like/bookmark/quote interaction loop. Trending and suggested creators support the timeline in the side rail. Large cross-platform discovery modules live in Explore rather than preceding the Home composer.

Bluesky is a secondary reference only for user-directed custom feeds and open social-web/federation affordances. Testagram retains its own identity, Blogger publishing ownership, Worker, D1, privacy and moderation rules.

The main CI pins Actions Rank v84 at `a821e573ae83bbbf5383cdd2ecebed6dbd83fd63`. That contract verifies the shared Blogger media orchestrator, global accessible Action Hub, canonical deep links, route registry, navigation-only PWA shell and release checks. It remains a read-only contract and never becomes a second runtime.

Version 47 also pins the protected moderator report and seller-verification workspace, the shared `APP_ROUTES` registry used by deep-link parsing, cold-load and browser-history restoration of the Saved/Home feed mode, and the open-ended infinite Home feed. Desktop Chromium acceptance covers anonymous moderator restrictions and authenticated review actions. The main Worker remains the only authority for moderation permissions and mutations.

## Unified search and federated deep-link bridge

Unified Search is owned by the main Testagram Worker. It merges Blogger-owned public post records, Testagram Page and community discussions, questions and answers, Pages, media metadata, member identities, and eligible federated objects without delegating application search or identity to the protocol package.

Federated search is scoped to the signed-in member's accepted remote follows. Each result carries the immutable ActivityPub object ID; opening it resolves that exact ID through the main Worker federation feed, which rechecks accepted-follow ownership, public visibility, deletion, moderation hides, and the member's remote-actor blocks. It does not depend on the first page of the remote timeline and never sends the user to a Blogger or remote-server redirect as the primary navigation.

The federation package remains pinned at `26b2374ccf66b022278a901ee5903c8245cb1e07` and supplies protocol serialization, parsing, validation, signatures, and conformance coverage. It does not own search ranking, result storage, Testagram deep links, API routes, or user permissions. The main Worker remains the adapter and policy enforcement point. CI tests the adapter and the pinned protocol package together. The authenticated Mastodon instance-discovery endpoint reads public instance metadata, NodeInfo and bounded peer lists; discovery never auto-follows or crawls peers.



## Shared Blogger media orchestration (Actions Rank contract v55)

The authoritative runtime uses one shared client orchestrator for profile avatars, post composition and threaded replies. It validates local files, prepares owner-scoped idempotent Blogger drafts, synchronizes saved posts, reconciles upload status and attaches only verified assets from the connected owner's Blogger media library. Blogger remains the permanent public binary store; Cloudflare routes and delivers media, while D1 stores lifecycle and reference metadata only. The documented Blogger API v3 method does not declare binary media upload support, so the member completes binary ingestion in Blogger's native editor. The legacy Worker binary-upload route remains disabled (HTTP 410). Private or encrypted media is never pushed through public Blogger storage or federation.


## Blogger media upload acceptance boundary

Supported JPEG/PNG/GIF images now use the documented Gmail API Mail2Blogger path: the Worker sends a bounded MIME attachment to the member's encrypted Blogger email-to-post address, then reconciles the unique Blogger draft marker and verifies the resulting Blogger-hosted image before registration. Gmail acceptance alone is not upload success. Video remains a metadata-only Blogger draft followed by the member's native Blogger editor upload. Real Google-account/Blogger acceptance and production OAuth configuration remain release prerequisites. Private media must never use public Blogger storage.


## Multi-source publishing and discovery boundary (YouTube)

YouTube is an external source adapter, not another media-storage backend. The production Worker owns the member-authorized OAuth grant, channel verification, encrypted refresh token, bounded uploads-playlist discovery, metadata-only D1 records, pause/exclude/disconnect controls, public-profile privacy enforcement, 30-day API-data refresh/deletion, and source serialization into the existing public posts/video feed response envelopes. Blogger remains the member-owned permanent host for Testagram-authored posts and uploaded media. Fediverse remains an independent ActivityPub source.

The Federation repository provides only a source-attributed ActivityStreams Video serializer for a canonical YouTube watch link; it must never claim a copied media URL or own OAuth, scheduling, D1 or feed delivery. Actions Rank contract version 72 governs the source-aware indexing/ranking and cross-repository validation rules; it must not host runtime code or user credentials. The existing frontend feed renderer is preserved.


## Competitive social capability integration (Actions Rank v72)

The coordinated feature branch adds X-style structured search operators to the unified Explore inventory and Mastodon-compatible ActivityStreams Hashtag serialization. The search operators are explicitly scoped to the loaded discovery window; this is not represented as full-archive search. Blogger post labels and authored hashtags are serialized by the Worker through the pinned Federation package, while topic follow/mute state and ranking remain in the main Worker. Actions Rank v72 verifies the package pin, protocol exports, Worker mapping and CI coverage. Quora-style knowledge network features, Bluesky-inspired custom feeds/starter packs, and existing Mastodon federation remain in the authoritative application; AT Protocol hosting, X-style live audio, scheduled Blogger publishing and cross-device workspace persistence remain separate engineering workstreams.


## Saved searches (Actions Rank v72)

Explore now supports owner-scoped saved searches. Members can name, save, rerun and delete their advanced search queries. The Worker enforces authenticated ownership, rate limits, per-member query uniqueness and safe input bounds. D1 cascade deletion and migration checks are covered by tests. The new migration is gated behind the explicit Worker release input; this PR does not apply it to production.


## Six-repository Blogger-first integration (Actions Rank v85)

Main CI pins the read-only Actions Rank v85 contract at `dd7b931215a7eb2ff726d89b08f2a61303c0ca00`. The contract is version 85 and validates the six-repository ownership boundary. Blogger is the only Testagram-authored public video destination: each member uploads through their own Blogger editor, Main verifies the exact owner-scoped post, and playback uses direct Blogger CDN media or Blogger's native `video.g` player. YouTube/Vimeo upload, embed and playback fallbacks are disabled; optional external metadata is read-only and never enters the Blogger-owned video inventory. Flutter consumes Main's API, API owns schemas/SDKs, Federation owns protocol primitives, and CDN owns compatibility fixtures only. Main remains the only production runtime and deploy authority.
