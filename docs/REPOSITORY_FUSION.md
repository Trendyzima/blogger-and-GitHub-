# Testagram ten-repository fusion contract

The API ten-organ registry PR #489 is merged. Actions Rank v126 ten-organ candidate remains open in PR #316; Main harmonization remains open in PR #1047.

Main CI validates the complete Actions Rank v126 contract source at `d3567d6488fc48e8510b80ed0ddad9ccb058275b`; it checks out the integration-contract source at `745b57beeb892e332a14f524a163f779aca7c78d` and calls adapters using the reusable verifier pinned at `d3567d6488fc48e8510b80ed0ddad9ccb058275b`; the source lock separately records Actions Rank mainline `91d2665b40332b7da771e69815d9e624ecb275b9` and the last accepted Main integration `70ba746b707f33ac78707432236997890387ac41`.

## Current contract and historical notes

The platform consists of exactly ten integrated repositories, all authoritative platform organs: Main, Flutter, API, Actions Rank, Federation, CDN compatibility, The Algorithm, Community Notes, `Testagram-backend-` and `federated-content`. Main is the sole production application/runtime and deploy authority. For this PR, Main CI checks the Actions Rank v126 contract source at `d3567d6488fc48e8510b80ed0ddad9ccb058275b` and merged API repository source snapshot at `2de7e072e2c33209856634b1f4867d29f69e84bb` (central ten-repository architecture contract revision `59aa9300ee3b4d64d2951c658bd6c137f4b0a879`); the production Worker API pin remains `3c36c9a0628f25c88273d26e780f520b34413fa3`. The source lock records current audited mainline pins: Actions Rank `91d2665b40332b7da771e69815d9e624ecb275b9`, Flutter `cca732240899f7ce04e919888bb2a2889ba64d80`, CDN `8567a0baf1b19813d38c83fe1bd18708c9ec6295`, Community Notes `099a5a58ead7e20b9e87a99f58983372683535fc`, bounded Backend worker `ca33bd8c350525645b6ecb21382deb1a3dad38f6`, Federation `220a5b621b5fc7378c829bf98a2a3405fd468bf0`, and Federated Content `99a7d91c7b0c2b7c302d59d35a5ffe8ed564ea9d`; Algorithm remains pinned to `0def3c93079285eb1e2771fffe3f2022540f80a0`. Federation's portable runtime package dependency remains separately pinned to `220a5b621b5fc7378c829bf98a2a3405fd468bf0`. Auxiliary Data Centre conformance source is pinned to `74d19fe6ee28593bfca5b00ea6e0a78058f16912` and is not a mesh receiver. The latest live production Worker audit reports build SHA `ba740ecee1f2d995d4b17e873ee3bce015908d12`, with healthy `/health` and cryptographic status, but `/api/public/posts` returns HTTP 503 `PUBLIC_FEED_SCHEMA_UNAVAILABLE`. The last read-only account-session schema audit also found the signed session-family revocation ledger missing. Main PR #1047 is a candidate source, not the deployed Worker. Production release remains blocked until the isolated additive feed and session-revocation migrations pass their schema audits and the public-feed smoke test returns HTTP 200. The API contract repository owns OpenAPI, schemas, SDKs and compatibility gates but does not host the production API runtime. The Algorithm and Community Notes remain offline evaluation/research organs. `Testagram-backend-` is one of the ten bounded support organs: it provides a bounded temporary video-feed ingestion/staging worker, stages metadata only, and provides the signed Route 1 Blogger publishing relay (disabled by default), and hosts the separately gated D1 command journal limited to `reaction.set.v1`, `blogger.blogs.reconcile.v1` and `blogger.blog.sync.v1`; it is not a durable media origin, identity authority or general-purpose backend. Route 2 calls the member-owned Blogger API directly but still requires Main admission, the shared idempotency key and canonical Main receipt reconciliation. Sections labelled v47, v55 or v72 below are historical implementation milestones; they do not override the current ownership, media or source-pin contract.

Discovery and creator directories use bounded cursor pagination with viewport-triggered continuation for the Home feed, Communities, Questions, nested replies and the creator monetization catalogue; accessible manual continuation controls remain available, and each loader stops only when its server cursor reports no further page.\n\nThe primary For You timeline is a single mixed social stream: text, images, native Blogger videos and eligible public federated posts compete in one candidate pool. Provider and media type are attribution/context, never fixed allocation quotas. The deterministic Main ranker applies freshness, explicit follows, topic affinity, capped real engagement, creator/topic diversity, exposure cooldown, user feedback and duplicate suppression. Following is strictly chronological. Gemini adds cached public-content topic annotations as weak evidence; Actions Rank evaluates algorithm quality asynchronously through GitHub Actions and never owns live ranking or production member data.

## Cloudflare ten-repository blueprint

The target Cloudflare control plane, ten-repository ownership map, Blogger-only binary storage boundary, D1 metadata contract, cache/privacy rules and gated deployment sequence are specified in [CLOUDFLARE_TEN_REPOSITORY_BLUEPRINT.md](CLOUDFLARE_TEN_REPOSITORY_BLUEPRINT.md). Main remains the only Cloudflare production runtime and deployment authority. Blogger remains the canonical binary origin; Cloudflare stores metadata and serves application APIs, never authored-media bytes.

## Single production authority

`Trendyzima/blogger-and-GitHub-` is the only production application and runtime. It owns the web application, Worker routes, D1 schema and versioned schema changes, member identities, social graph, moderation, conversation records, Blogger integration, canonical media references, and production deployment for `blueski.top`, `www.blueski.top` and `api.blueski.top`.

## Actions Rank integration contract

Main CI invokes the reusable Actions Rank fusion verifier pinned at `d3567d6488fc48e8510b80ed0ddad9ccb058275b` and checks the v126 integration contract against all ten authoritative source repositories; auxiliary Data Centre conformance is verified separately. It validates the Blogger binary origin, Cloudflare D1 metadata-only boundary, image upload transport, direct playback, API schemas, privacy, publishing and federation; Main hosts the reusable ten-node GitHub event orchestrator; Actions Rank supplies its pinned event verifier and offline evaluation, not a product runtime. Signed webhook events are published through the metadata-only outbox poller using Actions Rank's own repository-scoped GITHUB_TOKEN; no cross-repository PAT or repository_dispatch credential is required.

## Algorithm integration boundary

`Trendyzima/the-algorithm` is pinned as a research source, not a production ranking service. Its upstream source is AGPL-3.0. No source files are copied into Main and no standalone Docker/VPS service is deployed by this architecture. Any code reuse or adaptation requires an explicit AGPL source-offer/compliance review, Worker resource review, deterministic tests and safe fallback. Main remains the live ranking authority; Actions Rank evaluates improvements asynchronously.

## Community Notes integration boundary

`Trendyzima/communitynotes` is pinned as research and offline evaluation input. Its repository license is Apache-2.0; third-party models/data artifacts have separate notices and must be reviewed before reuse. Main owns note records, author attribution, ratings, consensus state, appeals, moderation and APIs. Notes are separate contextual annotations and never silently edit source posts.

## Blogger media delivery compatibility

`Trendyzima/cdn-` is pinned at `0402978816b4147976e13d3829bdaa8c234b27d3` as a static-asset compatibility test suite only. Main CI checks its Go tests for the CSS/JS/font/WASM allowlist, explicit public visibility, compatible origin MIME, bounded cache behavior and rejection of all member/federated media before origin access or cache writes. It is not a member-media proxy, media origin, HLS service or binary store. Its legacy containers and storage adapters are not deployed or published for Testagram.

## Protocol library

`Trendyzima/federation` is a reusable ActivityPub protocol package and conformance suite. The main application pins it to an immutable commit in both `package.json` and its CI checkout. CI tests the checked-out package before building the Worker. The current protocol pin is `220a5b621b5fc7378c829bf98a2a3405fd468bf0`, fail-closed public-only outbound Notes, validated Create activities, actor-owned Update builders, production actor/WebFinger origin and RFC9421 signature support. The Worker supplies its stored `/ap/actors/{userId}` URL directly to Actor, Note, Create and Follow serializers; it does not repair identity after serialization. Keep it immutable until a deliberate dependency update passes the complete runtime and conformance suites. It must never become a second Worker, API, database, VPS service, identity provider, or media store.

## Automation and contract guard

`Trendyzima/actions-rank` is a GitHub-Actions-only contract and validation companion. It checks out the authoritative application read-only and verifies its scheduled editorial, discovery, health and intelligence integration. The main application's CI checks out the Actions Rank v126 candidate contract at `d3567d6488fc48e8510b80ed0ddad9ccb058275b` and validates the exact Worker, media-attachment, privacy, publishing, federation and API integration tokens against Main's implementation. The Main and non-Main fusion adapters use the same immutable Actions Rank reusable verifier pin. YouTube is read-only metadata discovery only; Blogger remains the only Testagram-authored video destination and native playback provider. Actions Rank must not host a second publisher, runtime, API, database, or production credentials.

## Data and event flow

1. Blogger remains the canonical origin for member-authored posts and binary media; remote Fediverse attachments remain at their originating instances.
2. The Main Testagram Worker validates ownership, visibility, publication state and explicit federation consent, and stores only bounded remote attachment metadata.
3. D1 stores Testagram-owned identity references, social relationships, conversation mappings, moderation state, durable delivery jobs and media references—not remote media bytes.
4. The pinned federation package builds and validates protocol activities; the main Worker signs, persists, routes and delivers them.
5. GitHub Actions runs approved editorial scheduling and read-only operational intelligence. It never accesses private member data or writes directly to D1.
6. The web client uses the main Testagram APIs; clients do not connect directly to the protocol package or Actions Rank.

## Cross-repository release gate

Main CI checks out all ten authoritative repositories at reviewed immutable commits, separately checks auxiliary Data Centre conformance, runs the ten-node fusion verifier and Federation/Federated Content conformance tests, typechecks, builds, and validates the existing D1 schema. Actions Rank independently verifies the public main-branch runtime contract. A successful standalone repository build is not proof of cross-repository compatibility.

## Operational safety

No production deployment, DNS change, secret rotation, or broad federation activation is implied by a passing CI run. Those require their own explicit production checks. Blogger remains binary media authority; D1 stores metadata only. No R2 media store or competing database is introduced.


## Historical milestone: unified all-user feature directory (Actions Rank v47; superseded by v85)

The main Testagram frontend now renders the complete feature directory from one typed registry in both the desktop left rail and navigation drawer. The same route handler serves both surfaces; the compact mobile bar is a quick-access strip that opens the same directory. Public For You ranking is available to anonymous visitors, while follows, saved items, watch history and explicit preference feedback are optional account-level signals. The regression suite checks the shared navigation and public visitor ranking. Moderation remains role-gated and private content remains protected. Actions Rank v47 verifies these requirements as a read-only companion; the main Testagram repository remains the sole production runtime.

## Historical milestone: X.com-first frontend and deep-link integration (Actions Rank v47; superseded by v85)

Testagram's primary product reference is X.com: Home is a conversation-first timeline with a prominent composer, For You and Following controls, compact public posts and the full reply/repost/like/bookmark/quote interaction loop. Trending and suggested creators support the timeline in the side rail. Large cross-platform discovery modules live in Explore rather than preceding the Home composer.

Bluesky is a secondary reference only for user-directed custom feeds and open social-web/federation affordances. Testagram retains its own identity, Blogger publishing ownership, Worker, D1, privacy and moderation rules.

The main CI pins the read-only Actions Rank v101 contract at `101cde0b9d713ffaf77edebc5bd947aa555c485d`. That contract verifies the shared Blogger media orchestrator, full Worker media-attachment wiring, global accessible Action Hub, canonical deep links, route registry, navigation-only PWA shell and release checks. It remains a read-only contract and never becomes a second runtime.

Version 47 also pins the protected moderator report and seller-verification workspace, the shared `APP_ROUTES` registry used by deep-link parsing, cold-load and browser-history restoration of the Saved/Home feed mode, and the open-ended infinite Home feed. Desktop Chromium acceptance covers anonymous moderator restrictions and authenticated review actions. The main Worker remains the only authority for moderation permissions and mutations.

## Unified search and federated deep-link bridge

Unified Search is owned by the main Testagram Worker. It merges Blogger-owned public post records, Testagram Page and community discussions, questions and answers, Pages, media metadata, member identities, and eligible federated objects without delegating application search or identity to the protocol package.

Federated search is scoped to the signed-in member's accepted remote follows. Each result carries the immutable ActivityPub object ID; opening it resolves that exact ID through the main Worker federation feed, which rechecks accepted-follow ownership, public visibility, deletion, moderation hides, and the member's remote-actor blocks. It does not depend on the first page of the remote timeline and never sends the user to a Blogger or remote-server redirect as the primary navigation.

The federation package remains pinned at `220a5b621b5fc7378c829bf98a2a3405fd468bf0` and supplies protocol serialization, parsing, validation, signatures, and conformance coverage. It does not own search ranking, result storage, Testagram deep links, API routes, or user permissions. The main Worker remains the adapter and policy enforcement point. CI tests the adapter and the pinned protocol package together. The authenticated Mastodon instance-discovery endpoint reads public instance metadata, NodeInfo and bounded peer lists; discovery never auto-follows or crawls peers.



## Historical milestone: shared Blogger media orchestration (Actions Rank v55; superseded by v85)

The authoritative runtime uses one shared client orchestrator for profile avatars, post composition and threaded replies. It validates local files, prepares owner-scoped idempotent Blogger drafts, synchronizes saved posts, reconciles upload status and attaches only verified assets from the connected owner's Blogger media library. Blogger remains the permanent public binary store. Main may transiently forward image uploads through Mail2Blogger to the creator's own blog; video binaries upload directly in Blogger's native editor. Cloudflare D1 stores lifecycle and reference metadata only. Playback bytes and seek ranges go directly from the browser/player to Blogger; the Worker does not proxy playback. The documented Blogger API v3 method does not declare binary media upload support, so the member completes binary ingestion in Blogger's native editor. The legacy Worker binary-upload route remains disabled (HTTP 410). Private or encrypted media is never pushed through public Blogger storage or federation.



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

Explore now supports owner-scoped saved searches. Members can name, save, rerun and delete their advanced search queries. The Worker enforces authenticated ownership, rate limits, per-member query uniqueness and safe input bounds. D1 cascade deletion and schema-integrity checks are covered by tests. The schema revision is gated behind the explicit Worker release input; this PR does not apply it to production.


## Historical nine-repository Blogger-first integration (Actions Rank v99)

At that historical v99 snapshot, Main CI pinned the read-only Actions Rank contract at `ec88275ddc1f72cbb33c030253977c2047f97068`. The contract was version 99 and validates the nine-repository ownership boundary. Blogger is the only Testagram-authored public video destination: each member uploads through their own Blogger editor, Main verifies the exact owner-scoped post, and playback uses direct Blogger CDN media or Blogger's native `video.g` player. YouTube/Vimeo upload, embed and playback fallbacks are disabled; optional external metadata is read-only and never enters the Blogger-owned video inventory. Flutter consumes Main's API, API owns schemas/SDKs, Federation owns protocol primitives, and CDN owns compatibility fixtures only. Main remains the only production runtime and deploy authority.


## Repository nine: bounded video-feed metadata ingestion only

Trendyzima/Testagram-backend- is repository nine and may run the optional Blogger video-feed metadata ingestion/staging worker plus a separate disabled-by-default D1 command journal restricted to reaction.set.v1. The video worker stages metadata manifests only (never video binaries), with a four-hour maximum TTL, immediate deletion after Main acknowledges durable D1 acceptance, bounded admission/concurrency, quotas, and fail-closed cleanup. The journal accepts only reaction.set.v1, blogger.blogs.reconcile.v1 and blogger.blog.sync.v1 commands, is capped at 16 MiB/1,000 commands with a 24-hour command TTL, requires a distinct HMAC-SHA256 key, Cloudflare Access service-token pair, timestamp and one-use nonce, binds to loopback, and never executes SQL. D1_JOURNAL_ENABLED remains false until the dedicated migration, private ingress, account-specific D1 capacity classifier and staging replay/idempotency checks are verified. The VPS is not a second application backend, identity authority, durable media origin, federation host, or general-purpose runtime. Main independently verifies each video candidate against the member's connected Blogger blog and exact post before it can enter a feed. If the VPS is unavailable, normal Blogger/Cloudflare feeds, publishing, federation, and playback continue without it. See the Blogger_CLOUDFLARE_VPS_VIDEO_INGESTION.md and D1-primary Like/Unlike continuity contracts.

## Stories implementation boundary

The central OpenAPI document retains reusable Social Story schemas, but it currently publishes no `/api/social/stories` paths and the contracted route inventory contains no story operations. Main therefore has no active story API contract to implement, and the Flutter repository has no story-specific integration surface. This is a dormant schema/future-feature boundary, not a current cross-repository runtime mismatch. Social Desk continues to show clearly labelled 24-hour community highlights from existing Blogger-backed posts; it does not present them as published ephemeral Stories. If story creation is activated later, first define an approved owner-bound media model, then add Main authorization, expiry, visibility, moderation, view and reaction routes plus Flutter acceptance. Public Blogger media must not be presented as private/followers-only story media.


## Actions Rank v99 — AI-triggered algorithm quality loop

Historical v99 used a PAT-backed `repository_dispatch` for aggregate Gemini signals; that bridge is retired. Gemini annotation and live feed ranking remain inside Main. Actions Rank runs its own scheduled and manually dispatched offline quality evaluations against pinned read-only sources. Separately, signed GitHub webhook events flow through Main's metadata-only durable outbox; the Actions Rank poller publishes immutable event identities with its own repository-scoped `GITHUB_TOKEN` only after the canonical API registry activates mesh transport. No cross-repository PAT, `ACTIONS_RANK_DISPATCH_TOKEN`, or `BLUESKI_ACTIONS_WEBHOOK_TOKEN` is required for this outbox path.


## Auxiliary Data Centre conformance source (outside the ten)

`Trendyzima/Testagram-data-centre-` is auxiliary conformance support outside the authoritative ten and is not counted as a mesh receiver. It preserves historical PostgreSQL/B2/R2/MinIO and VPS designs for audit, and validates retention, deletion, recovery, privacy and resource boundaries. Those legacy media systems are superseded and are not deployed as Testagram product storage or runtime. Blogger stores creator media binaries; Cloudflare D1 stores metadata and verified references. Main remains the sole product runtime.

## Cross-organ signed service webhooks

The canonical API event schema is pinned from `Trendyzima/testagram-api` at `13a91efcb7241aab58325a17c4d3d397e2d4587f`: `contracts/events/platform-service-webhook-v1.schema.json`. All ten integrated organs have explicit producer identities and bounded event families. Delivery uses consumer-isolated HKDF/HMAC signing, exact-raw-body verification, replay protection, durable outbox admission, stable event IDs, idempotent acknowledgements, bounded retries and dead-letter handling. Federation's ActivityPub delivery remains a separate protocol; GitHub repository webhooks remain a control-plane mechanism. No production endpoints are registered or overwritten by this contract.
