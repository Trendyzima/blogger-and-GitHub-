# Testagram three-repository fusion contract

## Single production authority

`Trendyzima/blogger-and-GitHub-` is the only production application and runtime. It owns the web application, Worker routes, D1 schema and migrations, member identities, social graph, moderation, conversation records, Blogger integration, canonical media references, and production deployment for `testagram.site` and `www.testagram.site`.

## Protocol library

`Trendyzima/federation` is a reusable ActivityPub protocol package and conformance suite. The main application pins it to an immutable commit in both `package.json` and its CI checkout. CI tests the checked-out package before building the Worker. The current protocol pin is `270ad2404d3d93ee7ee0c340e02ff0ffe338d1fa`, the reviewed outbound-signature and Follow helper commit now merged into Federation main. Keep it immutable until a deliberate dependency update passes the complete runtime and conformance suites. It must never become a second Worker, API, database, VPS service, identity provider, or media store.

## Automation and contract guard

`Trendyzima/actions-rank` is a GitHub-Actions-only contract and validation companion. It checks out the authoritative application read-only and verifies its scheduled editorial, discovery, health and intelligence integration. The main application's CI checks out the immutable Actions Rank contract revision `e4130a9607d012109e57defe72d7e88cd4174fa6` and asserts its ownership boundaries, including the shared Blogger media orchestrator and picker used by profile avatars/covers, post composition, threaded replies, public community discussions, media-library ingestion, Marketplace product photos and Page branding. It must not host a second publisher, runtime, API, database, or production credentials.

## Data and event flow

1. Blogger remains the canonical origin for published blog posts and binary media.
2. The main Testagram Worker validates ownership, visibility, publication state and explicit federation consent.
3. D1 stores Testagram-owned identity references, social relationships, conversation mappings, moderation state, durable delivery jobs and media metadata.
4. The pinned federation package builds and validates protocol activities; the main Worker signs, persists, routes and delivers them.
5. GitHub Actions runs approved editorial scheduling and read-only operational intelligence. It never accesses private member data or writes directly to D1.
6. Web and Flutter clients use the main Testagram APIs; they do not connect directly to the protocol package or Actions Rank.

## Cross-repository release gate

The main CI checks out both companion repositories at reviewed immutable commits, validates ownership and pin consistency, runs federation conformance tests, runs Testagram's federation identity/security/delivery/conversation tests, typechecks, builds, and validates the D1 schema. Actions Rank independently verifies the public main-branch runtime contract. A successful standalone repository build is not proof of cross-repository compatibility.

## Operational safety

No production deployment, DNS change, secret rotation, or broad federation activation is implied by a passing CI run. Those require their own explicit production checks. Blogger remains binary media authority; D1 stores metadata only. No R2 media migration or competing database is introduced.


## Unified all-user feature directory (Actions Rank contract v47)

The main Testagram frontend now renders the complete feature directory from one typed registry in both the desktop left rail and navigation drawer. The same route handler serves both surfaces; the compact mobile bar is a quick-access strip that opens the same directory. Public For You ranking is available to anonymous visitors, while follows, saved items, watch history and explicit preference feedback are optional account-level signals. The regression suite checks the shared navigation and public visitor ranking. Moderation remains role-gated and private content remains protected. Actions Rank v47 verifies these requirements as a read-only companion; the main Testagram repository remains the sole production runtime.

## X.com-first frontend and deep-link integration (Actions Rank v47)

Testagram's primary product reference is X.com: Home is a conversation-first timeline with a prominent composer, For You and Following controls, compact public posts and the full reply/repost/like/bookmark/quote interaction loop. Trending and suggested creators support the timeline in the side rail. Large cross-platform discovery modules live in Explore rather than preceding the Home composer.

Bluesky is a secondary reference only for user-directed custom feeds and open social-web/federation affordances. Testagram retains its own identity, Blogger publishing ownership, Worker, D1, privacy and moderation rules.

The main CI pins Actions Rank v53 at `e4130a9607d012109e57defe72d7e88cd4174fa6`. That contract verifies the shared Blogger media orchestrator and shared media picker across profile, composer, public community, media library, Marketplace and Page surfaces, global accessible Action Hub, canonical deep links, route registry, navigation-only PWA shell and release checks. It remains a read-only contract and never becomes a second runtime.

Version 47 also pins the protected moderator report and seller-verification workspace, the shared `APP_ROUTES` registry used by deep-link parsing, cold-load and browser-history restoration of the Saved/Home feed mode, and the open-ended infinite Home feed. Desktop Chromium acceptance covers anonymous moderator restrictions and authenticated review actions. The main Worker remains the only authority for moderation permissions and mutations.

## Unified search and federated deep-link bridge

Unified Search is owned by the main Testagram Worker. It merges Blogger-owned public post records, Testagram Page and community discussions, questions and answers, Pages, media metadata, member identities, and eligible federated objects without delegating application search or identity to the protocol package.

Federated search is scoped to the signed-in member's accepted remote follows. Each result carries the immutable ActivityPub object ID; opening it resolves that exact ID through the main Worker federation feed, which rechecks accepted-follow ownership, public visibility, deletion, moderation hides, and the member's remote-actor blocks. It does not depend on the first page of the remote timeline and never sends the user to a Blogger or remote-server redirect as the primary navigation.

The federation package remains pinned at `270ad2404d3d93ee7ee0c340e02ff0ffe338d1fa` and supplies protocol serialization, parsing, validation, signatures, and conformance coverage. It does not own search ranking, result storage, Testagram deep links, API routes, or user permissions. The main Worker remains the adapter and policy enforcement point. CI tests the adapter and the pinned protocol package together.



## Shared Blogger media orchestration (Actions Rank contract v53)

The authoritative runtime uses one shared client orchestrator and `BloggerMediaPicker` across profile avatars/covers, post composition, threaded replies, media-library ingestion, Marketplace product photos and Page branding. Public community discussions use the same picker only when the community is public; the Worker rejects public Blogger assets in private communities. Images are sent from the local device through a bounded authenticated Worker request to the member-authorized Gmail API and Blogger's documented Mail2Blogger feature. The Worker reconciles the unique marker against the connected blog's drafts and registers an asset only after exact-post, provider-host and ownership verification. Gmail acceptance is not success. JPEG source files up to 12 MB are optimized to 3 MB; PNG/GIF are preserved and must be 3 MB or smaller. Pending upload keys are persisted by member/blog/purpose and reconciled after reload before retrying an uncertain send.

Video remains a metadata-only Blogger draft followed by the member's upload in Blogger's native editor. The shared picker makes the different image and video paths explicit. Marketplace, Page and profile APIs resolve asset IDs against the authenticated owner's registered Blogger media rather than trusting arbitrary URLs. Post attachment batches accept only existing owner-scoped media asset IDs; arbitrary URL registration is disabled. Blogger remains the permanent public binary store; Cloudflare routes bounded uploads and delivers verified media, while D1 stores encrypted Gmail/Mail2Blogger credentials, upload lifecycle and reference metadata only. Private-message attachments remain outside public Blogger storage. Federated media remains attributed to and served by its originating server; it is not re-uploaded to Blogger.

## Blogger media ingestion acceptance boundary

The code-level path for direct image ingestion is implemented with documented Mail2Blogger/Gmail APIs, exact draft-marker reconciliation, idempotent upload jobs and provider verification. The video path remains editor-mediated because Google's public Mail2Blogger documentation does not establish a supported video attachment workflow. This is not yet production-verified: a real Google OAuth client with the sensitive `gmail.send` scope, enabled Gmail API, a real connected Blogger blog configured to **Save emails as draft posts**, and Android/desktop acceptance tests must pass before the media pipeline can be called production-complete. Never claim a Gmail receipt is proof of Blogger storage. Do not use undocumented multipart Blogger REST calls, private editor endpoints, another permanent media store or Cloudflare binary storage.


## Connected-blog media ownership enforcement (Actions Rank contract v53)

Profile avatars and covers, Page branding, Marketplace product photos, and the media-library listing now resolve registered media through the authenticated owner's currently connected Blogger blog. The Worker rejects stale or disconnected-blog asset references; the client-supplied asset ID is never sufficient by itself. Private-message media remains excluded from public Blogger storage and direct-message UI remains text-only until a complete encrypted attachment protocol is implemented.
