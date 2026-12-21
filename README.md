# TESTAGRAM-MAIN — sole product runtime

## Purpose in the Testagram ecosystem

Main is the single authoritative Testagram product: web frontend, production Worker/API, identity and authorization, member-owned Blogger publishing, durable D1 catalogue, social feeds, creator and commerce surfaces, federation execution, and production releases for blueski.top. All other repositories integrate into this runtime; none may introduce a competing backend or identity authority.

**Boundary:** It alone owns production runtime, D1 state, member grants, publishing, API behavior and release/deployment configuration. Preserve each member's own Blogger blog and existing content ownership.


## Testagram's current nine-repository architecture (owner-approved)

This current contract supersedes older README references to six, seven or eight repositories and any conflicting historical deployment topology.

| Repository | Responsibility | Runtime boundary |
|---|---|---|
| blogger-and-GitHub- | Main webapp, sole production API, identity, authorization, D1 video catalogue, feeds, Blogger integration and releases | Sole product runtime |
| testagram-flutter-client- | Android/mobile UX, device media selection, native playback and client state | Client only; consumes Main APIs |
| testagram-api | Versioned API contracts, event schemas, OpenAPI, SDKs and compatibility rules | Contract authority; no runtime |
| actions-rank | Cross-repository CI, bounded ingestion orchestration, resource-policy checks and offline ranking evaluation | GitHub Actions control plane |
| federation | ActivityPub/WebFinger protocol primitives and serialization | Library; Main owns execution and identity |
| cdn- | Media-origin compatibility, HTTP range, cache and playback conformance tests | Compatibility tooling; no canonical media store |
| the-algorithm | Deterministic ranking logic, research and offline evaluation | No independent public ranking runtime |
| communitynotes | Community context/notes methodology, scoring research and offline evaluation | Main owns notes and moderation state |
| Testagram-backend- | Isolated temporary InstaBox video-discovery/validation worker and reusable ingestion logic | Optional bounded worker; not a second product backend |

### Unified video ingestion and delivery

The temporary InstaBox worker scans only public `blogspot.com` Atom feeds; custom-domain Blogger blogs remain supported through Main's normal synchronization path.

1. Main is authoritative for member identity, Google/Blogger grants, connected blog IDs, ownership, public visibility, the durable D1 video catalogue, feed APIs and deployment.
2. Actions Rank schedules or dispatches bounded jobs. The dedicated InstaBox worker in Testagram-backend- fetches Blogger post metadata and validates eligible video references; it does not own users, sessions, social records or the permanent catalogue.
3. Worker results use a versioned Testagram API contract. Main independently revalidates the member/blog/post relationship, visibility, canonical source and idempotency before upserting metadata.
4. Blogger remains the canonical binary host for public Blogger videos. D1 stores durable metadata and stable pagination keys, not video bytes. No temporary worker URL may enter a public feed.
5. The webapp and Flutter consume Main's public video/feed APIs. CDN and Flutter tests verify byte-range playback, seeking, buffering and Blogger's native video.g player.
6. Federation carries eligible public activity references without copying media. Ranking can reorder only Main-authorized candidate IDs. Community Notes adds separately attributed context and never silently edits source posts.
7. When InstaBox is idle or unavailable, previously indexed feed entries remain available. New discovery waits for the next successful run. Playback still depends on the canonical Blogger source being reachable.

### InstaBox resource and lifecycle policy

- Run only a dedicated video-ingestion workload, not the retired general-purpose Go API/PostgreSQL/MinIO stack.
- Wake only for real bounded jobs; no artificial keepalive probes or endless resume loops.
- Enforce job deadlines, concurrency limits, download byte caps, CPU/memory limits, disk watermarks, per-job scratch directories, log rotation and cleanup on success, failure, timeout and restart.
- Persist checkpoints and accepted metadata outside the worker before deleting scratch data. Never delete persistent databases, volumes or user media during cleanup.
- Allow provider auto-pause after each bounded batch. The orchestration runs hourly so even the default 30-minute idle policy can suspend the machine between jobs; it never wakes an operator-stopped machine. Disposable-machine deletion is allowed only after proving no durable state is stored on that machine.
- Keep secrets in approved GitHub Actions/Worker secret stores. Never put InstaBox credentials, Google grants or service tokens in client code, logs or committed files.
- Existing authentication, member-owned Blogger ownership and canonical production domains remain unchanged.

### Integration acceptance

Prove duplicate-safe discovery; Main-side ownership and visibility enforcement; durable feed availability while InstaBox is stopped; stable pagination; transient-fetch recovery; cleanup after success and crash; resource-limit enforcement; Blogger-native playback and HTTP range behavior; and no authentication regression. A green repository build alone is not system acceptance.

**This repository owns:** the Testagram webapp, production API, Cloudflare Worker/Pages and D1, identity and authorization, social graph, publishing, Blogger connection/discovery, permanent video metadata catalogue, public feeds, notifications, commerce and production release.

**Video integration:** this branch adds authenticated Main-owned source-list and candidate-registration endpoints. Main resolves each blog against the existing member grant, re-fetches canonical Blogger posts, verifies public visibility and native video references, and upserts through the existing D1 sync/index path. The public video feed and Blogger-native playback remain Main-owned. Do not move authentication or video bytes to InstaBox.

**Production domains:** blueski.top, www.blueski.top and api.blueski.top. Main is the only production API/runtime authority.

---

# Testagram — Social platform with decentralized publishing

> **Repository tag: `TESTAGRAM-MAIN`** — authoritative product, frontend, Cloudflare Worker/D1 runtime, production-domain and release repository. Federation protocol primitives live in `Trendyzima/federation`; cross-repository contract checks live in `Trendyzima/actions-rank`.

Testagram is the social platform: members have Testagram identities, profiles, timelines, follows, conversations, communities, notifications and native posts. Blogger is an optional, member-owned publishing and import connector—not the product identity, social graph or homepage. This repository owns the social application, API, Cloudflare Worker/D1 runtime, publishing integrations and release pipeline.

## Repository ownership and project scope

The owner-directed six-repository integration scope and ownership boundaries are documented in [docs/REPOSITORY-OWNERSHIP.md](docs/REPOSITORY-OWNERSHIP.md). Main remains the sole product/runtime authority; Flutter, API contracts, Actions Rank, Federation and CDN compatibility are integrated through versioned contracts.

## Historical six-repository baseline (superseded by the nine-repository architecture)

The owner-directed integration set is exactly:

1. `Trendyzima/blogger-and-GitHub-` — `TESTAGRAM-MAIN`: sole production application, Worker/D1, identity, publishing, media ownership and deployment authority.
2. `Trendyzima/testagram-flutter-client-` — `TESTAGRAM-FLUTTER`: native client, local media selection and native playback; consumes Main's public API only.
3. `Trendyzima/testagram-api` — `TESTAGRAM-API-CONTRACTS`: versioned OpenAPI/schemas/SDKs/source pins and compatibility CI; no runtime gateway.
4. `Trendyzima/actions-rank` — `TESTAGRAM-ACTIONS-RANK`: CI and cross-repository behavioral assertions; no product runtime.
5. `Trendyzima/federation` — `TESTAGRAM-FEDERATION`: ActivityPub protocol library; Main owns production federation execution.
6. `Trendyzima/cdn-` — `TESTAGRAM-CDN-COMPAT`: Blogger-origin delivery compatibility and authorization/range/cache-isolation fixtures; no competing canonical media store or required byte proxy.

Blogger is currently the binary host for Blogger-backed media, not the social platform itself. Each member can connect and publish through their own discovered Blogger blogs; Testagram owns the member identity, social graph, native text-post records, feed experience and interactions. Main owns one verified media lifecycle and asset index; D1 stores metadata only. Web and Android use native playback for verified direct Blogger media, while Blogger's tokenized native player remains provider-owned when that is the only valid playback reference. YouTube is not a required dependency or fallback. Blogger media is public-origin and must not be used for private or encrypted content.

Do not select similarly named repositories outside this exact six-repository scope. Preserve Main as the sole production runtime and source of truth. See [docs/REPOSITORY-OWNERSHIP.md](docs/REPOSITORY-OWNERSHIP.md) for the complete contract and release sequence.

## Architecture
- **Testagram** owns the social product: member identities and profiles, native Testagram posts, timelines, follow relationships, likes, replies, reposts, bookmarks, messages, notifications, communities, Pages, polls, discovery and moderation.
- **Blogger connector** stores the canonical source copy for Blogger-published articles and Blogger-hosted images/videos, labels, provider comments, archives and source URLs. It is one publishing/import destination among the Testagram social experience—not the homepage or social graph.
- **Cloudflare D1** stores social relationships and media metadata (ownership, Blogger URL, MIME type, dimensions, captions, and post references); it does not store media bytes.
- **Cloudflare Workers** enforce account ownership, accept bounded image uploads for the Gmail-to-Mail2Blogger workflow, reconcile Blogger drafts, provide feed discovery and media metadata, and validate registered Blogger media references before returning bounded `no-store` redirects. Direct Blogger-hosted video bytes, range requests, seeking and buffering are delivered browser-to-Blogger-CDN; the Worker does not relay video bytes. Cloudflare Cache API writes and R2 are not part of the registered-media path.
- **Member-owned media ingestion and playback:** photos selected in the shared composer are sent through the member-authorized Gmail API to that member's Blogger Mail2Blogger address, then reconciled against the uniquely marked Blogger draft and exact hosted image before being registered and attached to the Blogger post. JPEG sources up to 12 MB are optimized to a 3 MB delivery limit; PNG/GIF are preserved and must be 3 MB or smaller. Video publishing is Blogger-only: each member uploads through their own connected Blogger blog and Blogger's native editor. Testagram verifies the exact Blogger post and uses either the tokenized `/video.g` native player or direct Blogger CDN media in the shared Android/desktop feeds. YouTube/Vimeo uploads, embeds and player fallbacks are disabled; optional read-only external-source metadata never enters the Testagram-authored video inventory. Only verified, eligible public Blogger videos enter public feeds. D1 stores owner-scoped media metadata only; Blogger is the sole canonical binary host.
- **Social timeline** reads a unified, owner-aware feed from the Worker. It combines native Testagram posts, eligible posts from members' connected Blogger blogs and supported federated/video sources. Native Testagram posts are first-class feed entries; Blogger content is attributed to the member who connected that blog. Following, reactions, replies, reposts, bookmarks, profile identity and notifications are Testagram-owned records and work independently of Blogger.
- **GitHub Actions** builds/deploys the frontend and can publish a post to Blogger after an authorized manual workflow dispatch.
- GitHub Pages is a delivery surface for the interface, not a second content database.

`BLOG_URL` and `BLOG_ID` in `src/blogger.ts` are legacy/default Blogger source values used only for compatibility and local fallback paths. They are not the publishing destination for ordinary members. Each member publishes through a Blogger blog discovered and selected under that member's own authenticated Google authorization.

## Local development
```bash
npm install
npm run typecheck
npm run build
npm run dev
```

## GitHub Actions and Cloudflare secret contract

The following eight GitHub Actions repository Secrets are approved for the relevant release and editorial workflows. `BLOGGER_BLOG_ID` is optional and only configures a separately enabled platform editorial destination; it is not required for Worker deployment or member publishing. Whenever a workflow needs a configured credential or identifier, it must read it from `secrets.*`, never `vars.*`; unrelated feature flags may remain non-secret repository Variables:

- `BLOGGER_BLOG_ID`
- `BLOGGER_CLIENT_ID`
- `BLOGGER_CLIENT_SECRET`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `GEMINI_API_KEY`
- `TESTAGRAM_VAPID_PRIVATE_KEY`
- `TESTAGRAM_VAPID_PUBLIC_KEY`

The manual Cloudflare Worker release validates that `CLOUDFLARE_ACCOUNT_ID` matches the Cloudflare account owning the active `blueski.top` Cloudflare zone for both the Pages website and the `api.blueski.top` Worker custom domain, and uses `CLOUDFLARE_API_TOKEN` for control-plane operations. It injects `BLOGGER_BLOG_ID` only when the optional repository Secret is explicitly supplied for platform editorial compatibility; otherwise the Worker uses an empty value and does not assume a central Blogger account. The frontend obtains the unified public feed through `/api/public/posts`, which indexes each member's own connected Blogger blog and Testagram-owned posts. Blogger credentials and blog IDs never enter the browser bundle.

The Worker release synchronizes `BLOGGER_CLIENT_ID` and `BLOGGER_CLIENT_SECRET` to their same-named Worker secrets, `GEMINI_API_KEY` to the Gemini Worker secret, and the repository VAPID keys to Worker bindings `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. The public VAPID key is intentionally returned by the authenticated application's `/api/push/public-key` configuration endpoint for browser subscription; the private VAPID key is used only for server-side signing and is never returned. The deployment validates that the public/private P-256 key pair matches before release. The existing Worker `APP_CRYPTO_SECRET` is a separate encryption root and must remain present and unchanged; do not remove it or derive it from a newly rotated OAuth secret. `VAPID_SUBJECT` defaults to `mailto:admin@testagram.site` in `wrangler.toml`. Secret values must never be printed, committed, or exposed in logs; private credentials must never enter frontend bundles.

The workflow `.github/workflows/publish-to-blogger.yml` is a separately authorized platform editorial-publishing workflow, not the member publishing path. It also requires the additional `BLOGGER_REFRESH_TOKEN` GitHub Actions Secret for its dedicated editorial account. That extra credential is not part of the eight-secret release contract and is not used for member publishing. Member publishing uses each member's own connected Blogger blog and authorization through the authenticated Worker.

The editorial workflow's Google OAuth consent must grant `https://www.googleapis.com/auth/blogger`. Its refresh token is a private credential: never put it in frontend code, commits, issues, or logs. Ordinary members never use the shared editorial credential; they publish through their own connected-blog authorization.

Run it from **Actions → Publish a post to Blogger → Run workflow**. Start with draft mode and verify the post in Blogger before publishing.

## Current product capabilities and boundaries
- **Accounts and identity:** Testagram member accounts and profiles, Google sign-in, verified email, secure server-side sessions, encrypted Blogger refresh-token storage, and automatic discovery of every writable Blogger blog visible to the signed-in Google identity. Blogger is not required to read the social feed, follow people, message members or publish native text updates.
- **Publishing:** members can publish native text updates directly to Testagram without connecting Blogger. Long-form Blogger posts and Blogger-hosted media can be published through any selected member-owned connected blog; the resulting source remains attributed to its Testagram owner. Blogger connection is optional for core social networking.
- **Social interactions:** likes, Testagram replies, reposts, bookmarks, follows, notifications and reports are stored in Cloudflare D1 and synchronized through authenticated Worker APIs. These are shared account-backed records, not browser-only state.
- **Notification experience:** the unified inbox is available from the top navigation and full Notifications page. The dropdown shows recent activity, unread state and links into conversations, posts/comments, Q&A and marketplace orders. Like activity is grouped and the full inbox can show up to three recent participant avatars for a group. Optional local sound and foreground browser notifications are controlled by the member.
- **Notification device registration:** the app registers a service worker and supports Web Push subscription registration when VAPID_PUBLIC_KEY is configured on the Worker. Subscriptions are stored against the authenticated account; the auth secret is encrypted using the existing Worker encryption root. Members can remove a device subscription from Settings. The service worker handles push display and click-through routing. Background Web Push uses a durable D1 outbox and one-minute Worker cron, signs VAPID requests, fans notifications out to registered devices, retries transient failures with bounded backoff, removes expired endpoints and records terminal failures. Push requests contain no private post or message payload; taps open the authenticated notification inbox. Configure protected GitHub Actions secrets TESTAGRAM_VAPID_PUBLIC_KEY and TESTAGRAM_VAPID_PRIVATE_KEY; TESTAGRAM_VAPID_SUBJECT is optional and defaults to mailto:admin@testagram.site. Keep the key pair stable across deployments. Android Chrome can use the Web Push path; native Android/Firebase Cloud Messaging is a separate integration and is not claimed active.
- **Direct messages:** member search, conversation inboxes, message history, unread counts and read receipts. New message bodies are AES-GCM encrypted before D1 storage; the Worker decrypts them for the authorized conversation. This is encryption at rest, not device-to-device end-to-end encryption.
- **Curated social graph:** members can create public or private people lists, manage up to 100 accounts per list, and open a focused timeline from matching Testagram member profiles and eligible imported creators. Public starter packs introduce curated member collections; members can follow the eligible public accounts in a pack in one action. Private profiles remain hidden from public curation unless the viewer already follows them, blocked accounts are filtered, and pack-follow skips private or unavailable accounts. Lists and starter packs are stored in D1 and belong to Testagram's social graph.
- **Private moderation controls:** members can mute accounts without unfollowing or notifying them, and maintain up to 100 private keyword/phrase filters. Muted members and matching text are filtered from the member's unified social timeline; these preferences are private D1 records and do not alter public content.
- **Interactive polls:** members can attach a 2–4 option poll to a supported published post, choose a 1–30 day voting window, view totals and percentages, and change their vote while the poll is open. Poll questions/options and votes are Testagram interaction metadata in D1 keyed to the canonical Blogger post URL; one current vote per account is enforced by a database uniqueness constraint. Polls do not replace Blogger as the canonical post/media store.
- **Answer discussions:** each knowledge answer has a threaded comment area with authenticated posting, author/moderator deletion, mention notifications and notification deep links back to the question. Comments load in one batched request per question, are stored separately from Blogger post comments and cascade when an answer is deleted.
- **Pages, communities and knowledge exchange:** public Pages can be created, followed and updated by their owners/editors; public communities support membership and discussion; Questions & Answers supports questions, answers, answer votes, accepted answers and topic follows through the shared D1 backend.
- **General-audience baseline:** Blogger feed entries with clearly adult/explicit labels or matching text are filtered from discovery. The Worker also rejects obvious explicit terms in new posts, replies, community posts, questions, answers and direct messages. This is a text/label screening layer, not visual image recognition; media still needs human moderation and a real moderation review workflow before the platform can guarantee that every image/video is suitable for all ages.
- **Member profiles:** Testagram profiles, handles, bios, avatars, privacy controls, followers and following are first-class Testagram identities. Imported Blogger authors can be linked to a member only when ownership is verified; Blogger's author directory is not treated as the Testagram member directory.
- **Decentralized Blogger publishing:** each member connects blogs they own through their own Google authorization and publishes to a selected owned blog. The Worker verifies ownership and indexes eligible public posts from connected member blogs into the shared Testagram feed. The platform editorial account is separate and is never used as a member's publishing destination.
- **Unified social feed and comments:** native Testagram posts and eligible member-owned Blogger posts appear in one Testagram timeline. Testagram reactions, replies, reposts and social context are stored in D1 and remain owned by Testagram; Blogger's own comment surface remains accessible for Blogger-originated source posts.
- **Media:** Blogger remains the canonical binary host. Testagram sends supported JPEG/PNG/GIF images directly from the device through Blogger's documented Post using email (Mail2Blogger) feature via the member-authorized Gmail API, then reconciles the uniquely marked Blogger draft and verifies the exact Blogger-hosted image before attaching it. JPEG sources up to 12 MB are optimized locally to a 3 MB delivered limit; PNG/GIF must be 3 MB or smaller. Video continues through a metadata-only Blogger draft and Blogger's editor. D1 stores ownership, upload state, provider IDs and metadata only. For registered media, the Worker validates Blogger-hosted URLs and returns no-store redirects; the browser fetches video bytes, byte ranges and seek data directly from the Blogger CDN. The Worker does not relay or persist video binaries. The browser never receives Blogger OAuth credentials or the secret Mail2Blogger address.

## Authentication and deployment checks

The Worker deployment workflow normalizes outer whitespace from the Google OAuth client secret before testing and installing it. It probes Google's token endpoint with an intentionally invalid authorization code: `invalid_grant` confirms Google accepted the client credentials, while `invalid_client` is surfaced as a warning. The workflow then verifies the live Worker health endpoint, Google redirect, configured client ID fingerprint, exact callback URL, PKCE S256, and—when the credentials pass—the callback's Google token-exchange response.

The original encryption root is preserved separately as the Worker secret `APP_CRYPTO_SECRET`. Do not delete or overwrite that secret during OAuth client-secret rotation: it protects session signatures, encrypted Blogger refresh tokens, and encrypted direct messages. OAuth secret rotation updates `BLOGGER_CLIENT_SECRET` without changing the stored encryption root.

The Worker applies hashed per-IP rate limits to OAuth entry points and write APIs. It verifies the Google token audience, issuer, expiry and verified-email claim; session cookies are HttpOnly, Secure and SameSite=Lax. Logout revokes the current session rather than signing out every device.

## Known production boundaries

- Post likes, reposts and replies generate notifications for posts that Testagram itself publishes and records in its Blogger ownership index. Older Blogger posts not yet indexed do not have a reliable Testagram account owner for notification delivery.
- Abuse reports are validated and stored in D1. A moderator-only review console records reviewed/resolved/dismissed decisions and notes. To enable access, add a GitHub Actions repository secret named `TESTAGRAM_MODERATOR_EMAILS` containing one or more comma-separated Google-verified account email addresses. Without that allowlist, the moderation console remains locked.
- The unified Testagram timeline combines native Testagram posts with eligible content from member-owned connected Blogger blogs and supported Fediverse sources. It is not a single-blog feed or a Blogger-only homepage. Each Blogger item retains its verified Testagram owner and source blog; social identity and engagement remain Testagram-owned.
- Direct messages are encrypted at rest with a server-held key; they are not end-to-end encrypted between devices.
- Blogger video ingestion remains editor-mediated. Supported image ingestion uses the Gmail-to-Mail2Blogger path; Gmail acceptance is not proof of Blogger storage, and only a provider-verified Blogger asset may be attached. Real authenticated image/video acceptance, production OAuth consent configuration, provider latency, Blogger API quotas and sustained concurrency remain operational constraints that require measured production evidence. Text screening cannot replace visual moderation.

## Security
No OAuth tokens or API secrets are bundled into the client. Member publishing is performed through authenticated Testagram APIs using the member's own connected destination; the separate editorial GitHub Actions workflow is not used for ordinary members. Review workflow permissions and repository access before inviting contributors.


## Media ownership and upload workflow

For supported JPEG/PNG/GIF images, the Testagram composer sends the selected file through authenticated `POST /api/media/upload` to Gmail's documented media-upload URI, addressed only to the member's encrypted Blogger Post using email address. The Worker validates file signatures and ownership, records an idempotent upload job, and reconciles the unique subject marker against Blogger drafts. Gmail acceptance is only a delivery receipt: `GET /api/media/upload-status?key=…` returns a verified asset only after the exact Blogger draft and Blogger-hosted image pass provider verification. JPEG source files up to 12 MB are optimized locally to 3 MB; PNG/GIF must be 3 MB or smaller. Videos use `POST /api/media/upload-session` for metadata-only draft preparation; the member uploads the actual video in Blogger's editor, then returns to synchronize and verify the exact post. D1 stores metadata and stable references only; Blogger stores the binaries. For registered video, the Worker validates the creator-owned reference and resolves native Blogger player tokens with no-store responses; the browser fetches video bytes and byte ranges directly from Blogger's CDN. The Worker never relays or caches video bytes. The Photos & media page retains secure URL registration for existing Blogger-hosted media.


Support and privacy requests: testagramreels@gmail.com


## Testagram Marketplace

The Marketplace uses Cloudflare D1 for seller-owned listings, carts, orders and lifecycle history. Phase 2 adds seller-owned product editing, seller verification requests with moderator review, preference-aware notification creation, a personalized candidate-feed ranking endpoint, delivery event/tracking history, buyer refund requests with moderator decisions, and Safaricom Daraja STK Push initiation/callback reconciliation. Product prices are integer Kenyan shillings and product images remain HTTPS Blogger-hosted URLs. The feed ranking endpoint scores the candidate post keys supplied by the client using follow relationships, recency, reactions, replies, reposts and saved interest; blocked authors are excluded. Notification preferences are stored per account and unread/read state remains server-side.

M-Pesa is deliberately fail-closed until the Cloudflare Worker secrets `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_URL` and `MPESA_CALLBACK_TOKEN` are configured. Set `MPESA_ENV` to `sandbox` for testing or `production` only after Safaricom production approval. The callback URL must include the same high-entropy token configured in `MPESA_CALLBACK_TOKEN`. An STK request is never treated as payment: the callback must match the stored checkout request, amount, phone and receipt, and a Safaricom STK query must confirm success before the payment row is marked paid. Do not manually mark an order paid. Refund requests are workflow records; an approved refund must still be executed through the payment provider and only then marked processed. The first release still limits a cart to one seller per order.

## Creator studio and vertical video

The creator studio offers Quick post, Article/blog, and Video formats. Quick posts can derive their title from the first line; articles require a headline. Draft fields and format are saved locally on the current device. Video posts prioritize videos uploaded directly to the member's Blogger blog; YouTube links, if surfaced as external metadata, open as external links only and are never embedded or treated as published Testagram media. The Videos route presents a Blogger-only vertical scroll-snap feed, mounts the Blogger-native player only when predominantly visible, pauses off-screen native videos, and unmounts players when they leave view. Blogger uploads retain Blogger's native `/video.g` playback engine and documented controls; Testagram owns feed layout, visibility orchestration, attribution and recovery UI. Blogger autoplay is not assumed: browser autoplay policy and Blogger's native player behavior determine when playback can start, and viewers can use the built-in controls. Playback depends on the browser's autoplay policy and the source provider's embed permissions.


### Notifications
Testagram uses one server-owned notification pipeline for follows and follow requests, post likes, comments, @mentions, reposts, direct messages, Q&A answers and accepted answers, Page follows and updates, community joins and posts, and marketplace/payment/delivery/refund/seller-verification events. Each event is recorded in the notification event ledger and materialized into the signed-in user's in-app inbox. Likes are grouped per post in 15-minute windows rather than generating one inbox row per reaction. Notification preferences are account-scoped; unread state is synchronized by authenticated APIs, with the web client refreshing the inbox and unread badges every 15 seconds and when the tab becomes visible. Opening the inbox does not silently mark messages read; users can mark individual items or all items read. Blocked-account activity is excluded from the inbox. This is the in-app delivery channel; external email or browser/mobile push delivery is not claimed as active by this release.


## Continuous integration
Pull requests targeting `main` and pushes to `main` run `.github/workflows/testagram-ci.yml`. The credential-free CI checks frontend and Worker TypeScript, builds the production frontend, and executes the D1 schema in SQLite. It does not deploy production resources.


## GitHub Actions discovery and editorial automation

The `actions-rank` concept is fused into this authoritative repository; no separate automation service or new Testagram API layer is required. The companion [Actions Rank repository](https://github.com/Trendyzima/actions-rank) holds the v85 machine-readable ownership contract and CI guard only; it cannot deploy or run a second Testagram runtime.

- **Trending and hashtag discovery:** the existing Trending and Hashtags screens calculate hashtag and topic suggestions directly from posts already loaded in Testagram. No new Testagram endpoint, separate feed fetcher or data service is required.
- **Editorial publishing:** scheduled GitHub Actions select only human-approved entries from `content/editorial/` and publish through the existing Blogger OAuth integration. The global and publishing-specific switches default OFF.
- **Weekly intelligence:** produces a downloadable operational report from the local editorial publishing ledger.
- **Safety:** no direct D1/SQL/VPS access, no fake engagement, no member impersonation, Nairobi-local publishing windows, daily/category limits, content cooldowns and conservative duplicate reconciliation.

See [Actions Rank integration and operations](docs/ACTIONS_RANK_INTEGRATION.md). To enable publishing, verify the existing Blogger OAuth secrets belong to the clearly identified Testagram Editorial account, approve content explicitly, then set `TESTAGRAM_AUTOMATION_ENABLED` and `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED` in repository Actions Variables. Both remain disabled otherwise.
