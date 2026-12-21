# Testagram nine-repository fusion contract

## Current contract and historical notes

The owner-directed integration set is exactly nine repositories:

Repository nine is `Trendyzima/Testagram-backend-`, restricted to the optional bounded Blogger video-feed metadata ingestion worker; it is not a general backend, media origin, identity authority or federation runtime. (1) `Trendyzima/blogger-and-GitHub-` — sole production webapp, Main Worker and Cloudflare runtime; (2) `Trendyzima/testagram-flutter-client-` — Android client; (3) `Trendyzima/testagram-api` — OpenAPI, schemas and SDKs; (4) `Trendyzima/actions-rank` — read-only integration contract and asynchronous GitHub Actions evaluation; (5) `Trendyzima/federation` — ActivityPub protocol primitives and conformance tests; (6) `Trendyzima/cdn-` — Blogger CDN compatibility fixtures; (7) `Trendyzima/the-algorithm` — offline ranking research/evaluation; (8) `Trendyzima/communitynotes` — offline notes/scoring research; and (9) `Trendyzima/Testagram-backend-` — existing Go/PostgreSQL backend and reported Instabox deployment, migration source only. `Trendyzima/Testagram-data-centre-` remains supporting/legacy, not a competing production system. Main is the sole product runtime and authorization/data authority. The target backend is member-owned Blogger + Cloudflare, with an optional VPS restricted to four-hour, metadata-only Blogger video-feed staging; the VPS never stores video bytes, hosts federation or becomes a general-purpose backend. Production domains are `blueski.top`, `www.blueski.top` and `api.blueski.top`; `testagram.site` is not a production domain. The current Actions Rank pin is `2a1a265e8538375624b0383519c8602755ab3e17`, the API contract pin is `b753001204cb0da34037c3fdaac3e119c0f99406`, the Federation protocol pin is `b9edb345fbe577519bee1c5f4380b424e7629375`, and the CDN compatibility pin is `b9f52d75f03fc6e912cc427226a77c1b11064008`. The Algorithm is ranking research/offline evaluation only, and Community Notes is note/scoring research/offline evaluation only; neither is a standalone production service.

The primary For You timeline is a single mixed social stream: text, images, native Blogger videos and eligible public federated posts compete in one candidate pool. Provider and media type are attribution/context, never fixed allocation quotas. The deterministic Main ranker applies freshness, explicit follows, topic affinity, capped real engagement, creator/topic diversity, exposure cooldown, user feedback and duplicate suppression. Following is strictly chronological. Gemini adds cached public-content topic annotations as weak evidence; Actions Rank evaluates algorithm quality asynchronously through GitHub Actions and never owns live ranking or production member data.

## Single production authority

`Trendyzima/blogger-and-GitHub-` is the only production application and runtime. It owns the web application, Worker routes, D1 schema and migrations, member identities, social graph, moderation, conversation records, Blogger integration, canonical media references, and production deployment for `blueski.top`, `www.blueski.top` and `api.blueski.top`.

## Actions Rank integration contract

Main CI checks the immutable Actions Rank integration contract at `2a1a265e8538375624b0383519c8602755ab3e17` against the current Main source and pinned Federation protocol tree. This makes Actions Rank's ownership, Blogger-only media, feed, AI and privacy requirements a Main release prerequisite; it does not make Actions Rank a runtime.

## Algorithm integration boundary

`Trendyzima/the-algorithm` is pinned as a research source, not a production ranking service. Its upstream source is AGPL-3.0. No source files are copied into Main and no standalone Docker/VPS service is deployed by this architecture. Any code reuse or adaptation requires an explicit AGPL source-offer/compliance review, Worker resource review, deterministic tests and safe fallback. Main remains the live ranking authority; Actions Rank evaluates improvements asynchronously.

## Community Notes integration boundary

`Trendyzima/communitynotes` is pinned as research and offline evaluation input. Its repository license is Apache-2.0; third-party models/data artifacts have separate notices and must be reviewed before reuse. Main owns note records, author attribution, ratings, consensus state, appeals, moderation and APIs. Notes are separate contextual annotations and never silently edit source posts.

## Blogger media delivery compatibility

`Trendyzima/cdn-` is pinned at `e87cdceea5aade36b9dcd9821977422a5d186923` as a compatibility test suite only. Main CI checks its Go tests against the Blogger-origin range, token-preservation and cache-isolation rules. It is not a CDN runtime, media origin, proxy, HLS service or binary store. Its legacy containers and storage adapters are not deployed or published for Testagram.

## Protocol library

`Trendyzima/federation` is a reusable ActivityPub protocol package and conformance suite. The main application pins it to an immutable commit in both `package.json` and its CI checkout. CI tests the checked-out package before building the Worker. The current protocol pin is `b9edb345fbe577519bee1c5f4380b424e7629375`, fail-closed public-only outbound Notes, validated Create activities, actor-owned Update builders, production actor/WebFinger origin and RFC9421 signature support. The Worker supplies its stored `/ap/actors/{userId}` URL directly to Actor, Note, Create and Follow serializers; it does not repair identity after serialization. Keep it immutable until a deliberate dependency update passes the complete runtime and conformance suites. It must never become a second Worker, API, database, VPS service, identity provider, or media store.

## Automation and contract guard

`Trendyzima/actions-rank` is a GitHub-Actions-only contract and validation companion. It checks out the authoritative application read-only and verifies its scheduled editorial, discovery, health and intelligence integration. The main application's CI checks out the immutable Actions Rank v95 contract at `2a1a265e8538375624b0383519c8602755ab3e17` and validates the exact Worker, media-attachment, privacy, publishing, federation and API integration tokens against Main's implementation. YouTube is read-only metadata discovery only; Blogger remains the only Testagram-authored video destination and native playback provider. Actions Rank must not host a second publisher, runtime, API, database, or production credentials.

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


## Historical milestone: unified all-user feature directory (Actions Rank v47; superseded by v85)

The main Testagram frontend now renders the complete feature directory from one typed registry in both the desktop left rail and navigation drawer. The same route handler serves both surfaces; the compact mobile bar is a quick-access strip that opens the same directory. Public For You ranking is available to anonymous visitors, while follows, saved items, watch history and explicit preference feedback are optional account-level signals. The regression suite checks the shared navigation and public visitor ranking. Moderation remains role-gated and private content remains protected. Actions Rank v47 verifies these requirements as a read-only companion; the main Testagram repository remains the sole production runtime.

## Historical milestone: X.com-first frontend and deep-link integration (Actions Rank v47; superseded by v85)

Testagram's primary product reference is X.com: Home is a conversation-first timeline with a prominent composer, For You and Following controls, compact public posts and the full reply/repost/like/bookmark/quote interaction loop. Trending and suggested creators support the timeline in the side rail. Large cross-platform discovery modules live in Explore rather than preceding the Home composer.

Bluesky is a secondary reference only for user-directed custom feeds and open social-web/federation affordances. Testagram retains its own identity, Blogger publishing ownership, Worker, D1, privacy and moderation rules.

The main CI pins the read-only Actions Rank v95 contract at `2a1a265e8538375624b0383519c8602755ab3e17`. That contract verifies the shared Blogger media orchestrator, full Worker media-attachment wiring, global accessible Action Hub, canonical deep links, route registry, navigation-only PWA shell and release checks. It remains a read-only contract and never becomes a second runtime.

Version 47 also pins the protected moderator report and seller-verification workspace, the shared `APP_ROUTES` registry used by deep-link parsing, cold-load and browser-history restoration of the Saved/Home feed mode, and the open-ended infinite Home feed. Desktop Chromium acceptance covers anonymous moderator restrictions and authenticated review actions. The main Worker remains the only authority for moderation permissions and mutations.

## Unified search and federated deep-link bridge

Unified Search is owned by the main Testagram Worker. It merges Blogger-owned public post records, Testagram Page and community discussions, questions and answers, Pages, media metadata, member identities, and eligible federated objects without delegating application search or identity to the protocol package.

Federated search is scoped to the signed-in member's accepted remote follows. Each result carries the immutable ActivityPub object ID; opening it resolves that exact ID through the main Worker federation feed, which rechecks accepted-follow ownership, public visibility, deletion, moderation hides, and the member's remote-actor blocks. It does not depend on the first page of the remote timeline and never sends the user to a Blogger or remote-server redirect as the primary navigation.

The federation package remains pinned at `b9edb345fbe577519bee1c5f4380b424e7629375` and supplies protocol serialization, parsing, validation, signatures, and conformance coverage. It does not own search ranking, result storage, Testagram deep links, API routes, or user permissions. The main Worker remains the adapter and policy enforcement point. CI tests the adapter and the pinned protocol package together. The authenticated Mastodon instance-discovery endpoint reads public instance metadata, NodeInfo and bounded peer lists; discovery never auto-follows or crawls peers.



## Historical milestone: shared Blogger media orchestration (Actions Rank v55; superseded by v85)

The authoritative runtime uses one shared client orchestrator for profile avatars, post composition and threaded replies. It validates local files, prepares owner-scoped idempotent Blogger drafts, synchronizes saved posts, reconciles upload status and attaches only verified assets from the connected owner's Blogger media library. Blogger remains the permanent public binary store; Cloudflare routes and delivers media, while D1 stores lifecycle and reference metadata only. The documented Blogger API v3 method does not declare binary media upload support, so the member completes binary ingestion in Blogger's native editor. The legacy Worker binary-upload route remains disabled (HTTP 410). Private or encrypted media is never pushed through public Blogger storage or federation.



## Unified Blogger publishing and vertical Watch experience

Testagram's composer sends each member's photos and videos to the selected Blogger blog that the member owns or has writable access to. Supported small JPEG/PNG/GIF photos use the member-authorized Mail2Blogger attachment path; if that optional email route is not configured, the composer can hand the same image to the Blogger editor. Larger/modern image formats and videos use a uniquely marked, owner-scoped Blogger draft and Blogger's native Insert image/Insert video editor. Main reconciles the exact draft, verifies the Blogger-hosted media and only then allows publication. Blogger remains the canonical binary store; Testagram does not proxy authored video bytes to a competing object store.

The web Watch surface and Flutter Watch tab use a vertical, snap-to-item, active-video-first presentation. Playback is paused when an item or app is inactive; the feed preloads only nearby content and continues pagination as the member swipes. The web feed retains its For You, Following and Latest controls, creator/topic discovery, reactions, replies, reposts, saves, sharing and watch history. Native direct playback is used only for verified Blogger media; Blogger's native player is used for its tokenized embeds. YouTube is never a Testagram-authored upload or playback fallback.


## Blogger media upload acceptance boundary

Supported JPEG/PNG/GIF images now use the documented Gmail API Mail2Blogger path: the Worker sends a bounded MIME attachment to the member's encrypted Blogger email-to-post address, then reconciles the unique Blogger draft marker and verifies the resulting Blogger-hosted image before registration. Gmail acceptance alone is not upload success. Video remains a metadata-only Blogger draft followed by the member's native Blogger editor upload. Real Google-account/Blogger acceptance and production OAuth configuration remain release prerequisites. Private media must never use public Blogger storage.


## Multi-source discovery boundary (YouTube metadata only)

YouTube is an external source adapter, not another media-storage backend. The production Worker owns the member-authorized OAuth grant, channel verification, encrypted refresh token, bounded uploads-playlist discovery, metadata-only D1 records, pause/exclude/disconnect controls, public-profile privacy enforcement, 30-day API-data refresh/deletion, and source serialization into the existing public posts/video feed response envelopes. Blogger remains the member-owned permanent host for Testagram-authored posts and uploaded media. Fediverse remains an independent ActivityPub source.

The Federation repository provides only a source-attributed ActivityStreams Video serializer for a canonical YouTube watch link; it must never claim a copied media URL or own OAuth, scheduling, D1 or feed delivery. Historical Actions Rank v72 governed that milestone's source-aware indexing/ranking. The current v85 contract supersedes it and remains a read-only validation companion; it must not host runtime code or user credentials. The existing frontend feed renderer is preserved.


## Historical milestone: competitive social capability integration (Actions Rank v72; superseded by v85)

The coordinated feature branch adds X-style structured search operators to the unified Explore inventory and Mastodon-compatible ActivityStreams Hashtag serialization. The search operators are explicitly scoped to the loaded discovery window; this is not represented as full-archive search. Blogger post labels and authored hashtags are serialized by the Worker through the pinned Federation package, while topic follow/mute state and ranking remain in the main Worker. Historical Actions Rank v72 verified the package pin, protocol exports, Worker mapping and CI coverage; the current v85 contract is authoritative. Quora-style knowledge network features, Bluesky-inspired custom feeds/starter packs, and existing Mastodon federation remain in the authoritative application; AT Protocol hosting, X-style live audio, scheduled Blogger publishing and cross-device workspace persistence remain separate engineering workstreams.


## Saved searches (historical Actions Rank v72 milestone; current v85 contract)

Explore now supports owner-scoped saved searches. Members can name, save, rerun and delete their advanced search queries. The Worker enforces authenticated ownership, rate limits, per-member query uniqueness and safe input bounds. D1 cascade deletion and migration checks are covered by tests. The new migration is gated behind the explicit Worker release input; this PR does not apply it to production.


## Nine-repository Blogger + Cloudflare + bounded VPS video ingestion (Actions Rank v95)

Main CI pins the read-only Actions Rank v95 contract at `2a1a265e8538375624b0383519c8602755ab3e17` and the central API contract repository at `b753001204cb0da34037c3fdaac3e119c0f99406`. The nine-repository ownership boundary is explicit: Main owns the only production runtime, Flutter is a client, API owns contracts/SDKs, Federation owns protocol primitives, CDN owns compatibility fixtures, The Algorithm and Community Notes are offline research, and Testagram-backend is the ninth migration source. Blogger is the only Testagram-authored public video destination: each member uploads through their own Blogger editor, Main verifies the exact owner-scoped post, and playback uses direct Blogger CDN media or Blogger's native `video.g` player. YouTube/Vimeo upload, embed and playback fallbacks are disabled; optional external metadata is read-only and never enters the Blogger-owned video inventory. Main remains the only production runtime and deploy authority.


## Stories implementation boundary

The API contract currently describes `/api/social/stories` as requiring a private ready Data Centre media object, while the owner-directed nine-repository product set explicitly excludes a Data Centre runtime and the authoritative Main Worker does not currently implement `/api/social/stories`. That is a real contract/runtime gap, not a UI-only omission. Social Desk therefore shows clearly labelled 24-hour community highlights from existing Blogger-backed posts; it does not pretend those highlights are published ephemeral Stories. Before enabling story creation, reconcile the API contract with the approved media ownership model, implement owner-bound media authorization, expiry, visibility, moderation, view and reaction routes in Main, and add Flutter acceptance. Public Blogger media must not be presented as private/followers-only story media.


## Actions Rank v95 — AI-triggered algorithm quality loop

Main's Gemini provider annotates eligible public post metadata. After successful cache-miss annotation batches, Main emits a privacy-minimized `ai_topic_batch` signal to Actions Rank, globally throttled to one event per ten minutes. The signal contains only a signal ID, timestamp, fixed source/type, model alias and aggregate counts; no post content, topic names, member identifiers, private histories, credentials or production database access are transmitted. GitHub Actions runs asynchronous feed-quality and ranking regression suites. Main remains the only live per-member ranking runtime; GitHub Actions never blocks feed requests and no VPS is used. Event dispatch is activated by the optional Main Worker secret `ACTIONS_RANK_DISPATCH_TOKEN`.
