# Testagram Social — Blogger-first

> **Repository tag: `TESTAGRAM-MAIN`** — authoritative product, frontend, Cloudflare Worker/D1 runtime, production-domain and release repository. Federation protocol primitives live in `Trendyzima/federation`; cross-repository contract checks live in `Trendyzima/actions-rank`.

Blogger is the canonical content and media platform. This repository contains the social-reading interface, build pipeline, and explicitly dispatched publishing automation.

## Repository ownership and project scope

The canonical three-repository allowlist, ownership boundaries, branch policy and cross-repository workflow are documented in [docs/REPOSITORY-OWNERSHIP.md](docs/REPOSITORY-OWNERSHIP.md). Only `Trendyzima/blogger-and-GitHub-`, `Trendyzima/actions-rank` and `Trendyzima/federation` are in this engineering workstream.

## Canonical Testagram repository allowlist — do not substitute repositories

This README belongs to the exact repository **`Trendyzima/blogger-and-GitHub-`**, permanently tagged **`TESTAGRAM-MAIN`**.

The only production application and runtime authority: testagram.site and www.testagram.site, frontend, Cloudflare Worker/D1, production release workflows, member identity, social data, publishing orchestration, feeds, media ownership, notifications, moderation and production federation integration.

The complete and exclusive three-repository Testagram workstream is:

1. **[Trendyzima/blogger-and-GitHub-](https://github.com/Trendyzima/blogger-and-GitHub-) — `TESTAGRAM-MAIN`**: production application/runtime authority.
2. **[Trendyzima/actions-rank](https://github.com/Trendyzima/actions-rank) — `TESTAGRAM-ACTIONS-RANK`**: GitHub Actions integration contract and CI guard only.
3. **[Trendyzima/federation](https://github.com/Trendyzima/federation) — `TESTAGRAM-FEDERATION`**: reusable ActivityPub protocol package only.

**Repository-selection rule:** When the project owner says “Testagram”, “the three repos”, “these repositories”, or asks to continue, audit, upgrade, merge or deploy this project, use only those three exact `Trendyzima/` repository names. Never select a repository by a similar name, search-result ranking, README mention, dependency, fork, archive, or prior conversation. In particular, do not substitute `testagram-api`, `Testagram-backend-`, `Testagram-data-centre-`, `testagram-flutter-client-`, `cdn-`, `federated-content`, or `the-algorithm`. Those are outside this owner-approved three-repository scope unless the owner explicitly changes this allowlist.

**Change ownership:** Implement product/runtime changes in Main; protocol-only changes in Federation; cross-repository assertions and immutable source pins in Actions Rank. Actions Rank must never become a second runtime. Federation must never become a separate production service by assumption. Main alone controls production domains, Worker/D1 release and runtime authorization. Member Blogger publishing remains decentralized: each member publishes to their own authorized Blogger blog.

Before every repository operation, verify the exact owner/name, default branch and current commit. Before merging, inspect the complete diff and current-base CI. Never infer production deployment from CI success. Do not rotate or replace existing production secrets as part of routine repository work.

The canonical ownership policy is also maintained in [Main's repository ownership document](https://github.com/Trendyzima/blogger-and-GitHub-/blob/main/docs/REPOSITORY-OWNERSHIP.md). If this link or the allowlist conflicts with an old branch, stale PR, or another repository's documentation, this exact three-repository allowlist and the project owner's explicit instruction take precedence.

## Architecture
- **Blogger** stores canonical posts, HTML content, Blogger-hosted images/videos, labels, comments, archives, and public URLs.
- **Cloudflare D1** stores social relationships and media metadata (ownership, Blogger URL, MIME type, dimensions, captions, and post references); it does not store media bytes.
- **Cloudflare Workers** enforce account ownership, accept bounded image uploads for the Gmail-to-Mail2Blogger workflow, reconcile Blogger drafts, provide feed discovery and media metadata, and validate registered Blogger media references before returning bounded `no-store` redirects. Direct Blogger-hosted video bytes, range requests, seeking and buffering are delivered browser-to-Blogger-CDN; the Worker does not relay video bytes. Cloudflare Cache API writes and R2 are not part of the registered-media path.
- **Member-owned media ingestion and playback:** photos selected in the shared composer are sent through the member-authorized Gmail API to that member's Blogger Mail2Blogger address, then reconciled against the uniquely marked Blogger draft and exact hosted image before being registered and attached to the Blogger post. JPEG sources up to 12 MB are optimized to a 3 MB delivery limit; PNG/GIF are preserved and must be 3 MB or smaller. Video publishing is Blogger-first: the member's own Blogger blog is the primary publishing and playback destination, using Blogger's native editor and native Blogger video player. Testagram resolves and embeds the creator's tokenized `/video.g` player in the shared Android/desktop feeds while preserving the exact connected-blog ownership and public-post checks. YouTube remains an optional secondary destination through the member's own channel, with resumable 8 MB chunks, file-fingerprint-bound retries, encrypted resumable-session storage, provider processing checks and channel-ownership verification. Public video discovery prioritizes four Blogger videos for each secondary-provider item; YouTube is retained without dominating the feed. Only verified, eligible public videos enter public feeds; private/unlisted YouTube videos stay out. D1 stores encrypted provider credentials/session capabilities, ownership, upload state and media metadata only; Blogger and YouTube remain the permanent binary hosts.
- **Testagram** reads the shared public-post index exposed by its Worker. The index aggregates eligible public posts from connected member-owned Blogger blogs, preserves author/blog ownership, and powers the responsive social feed and discovery interface. Author records build read-only member profile cards; each profile links to the member's Blogger identity and filters that author's indexed posts.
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

The following eight GitHub Actions repository Secrets are the approved Testagram release configuration. Whenever a workflow needs one of these credentials or identifiers, it must read it from `secrets.*`, never `vars.*`; unrelated feature flags may remain non-secret repository Variables:

- `BLOGGER_BLOG_ID`
- `BLOGGER_CLIENT_ID`
- `BLOGGER_CLIENT_SECRET`
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `GEMINI_API_KEY`
- `TESTAGRAM_VAPID_PRIVATE_KEY`
- `TESTAGRAM_VAPID_PUBLIC_KEY`

The manual Cloudflare Worker release validates that `CLOUDFLARE_ACCOUNT_ID` exactly matches the Cloudflare account owning `testagram.site`, and uses `CLOUDFLARE_API_TOKEN` for control-plane operations. It injects `BLOGGER_BLOG_ID` as the public Worker configuration value after resolving the value supplied by the repository Secret. The static frontend build does not receive Blogger credentials or the Blogger blog ID; it obtains public feed data through the authoritative Worker API. This keeps backend publishing configuration out of the browser bundle.

The Worker release synchronizes `BLOGGER_CLIENT_ID` and `BLOGGER_CLIENT_SECRET` to their same-named Worker secrets, `GEMINI_API_KEY` to the Gemini Worker secret, and the repository VAPID keys to Worker bindings `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. The public VAPID key is intentionally returned by the authenticated application's `/api/push/public-key` configuration endpoint for browser subscription; the private VAPID key is used only for server-side signing and is never returned. The deployment validates that the public/private P-256 key pair matches before release. The existing Worker `APP_CRYPTO_SECRET` is a separate encryption root and must remain present and unchanged; do not remove it or derive it from a newly rotated OAuth secret. `VAPID_SUBJECT` defaults to `mailto:admin@testagram.site` in `wrangler.toml`. Secret values must never be printed, committed, or exposed in logs; private credentials must never enter frontend bundles.

The workflow `.github/workflows/publish-to-blogger.yml` is a separately authorized platform editorial-publishing workflow, not the member publishing path. It also requires the additional `BLOGGER_REFRESH_TOKEN` GitHub Actions Secret for its dedicated editorial account. That extra credential is not part of the eight-secret release contract and is not used for member publishing. Member publishing uses each member's own connected Blogger blog and authorization through the authenticated Worker.

The editorial workflow's Google OAuth consent must grant `https://www.googleapis.com/auth/blogger`. Its refresh token is a private credential: never put it in frontend code, commits, issues, or logs. Ordinary members never use the shared editorial credential; they publish through their own connected-blog authorization.

Run it from **Actions → Publish a post to Blogger → Run workflow**. Start with draft mode and verify the post in Blogger before publishing.

## Current product capabilities and boundaries
- **Accounts:** Google sign-in, verified email, secure server-side sessions, encrypted Blogger refresh-token storage, and discovery of blogs the signed-in member owns.
- **Publishing:** authenticated members publish to a connected Blogger blog through the Blogger API. Blogger remains canonical for public post HTML, labels, media and URLs.
- **Social interactions:** likes, Testagram replies, reposts, bookmarks, follows, notifications and reports are stored in Cloudflare D1 and synchronized through authenticated Worker APIs. These are shared account-backed records, not browser-only state.
- **Notification experience:** the unified inbox is available from the top navigation and full Notifications page. The dropdown shows recent activity, unread state and links into conversations, posts/comments, Q&A and marketplace orders. Like activity is grouped and the full inbox can show up to three recent participant avatars for a group. Optional local sound and foreground browser notifications are controlled by the member.
- **Notification device registration:** the app registers a service worker and supports Web Push subscription registration when VAPID_PUBLIC_KEY is configured on the Worker. Subscriptions are stored against the authenticated account; the auth secret is encrypted using the existing Worker encryption root. Members can remove a device subscription from Settings. The service worker handles push display and click-through routing. Background Web Push uses a durable D1 outbox and one-minute Worker cron, signs VAPID requests, fans notifications out to registered devices, retries transient failures with bounded backoff, removes expired endpoints and records terminal failures. Push requests contain no private post or message payload; taps open the authenticated notification inbox. Configure protected GitHub Actions secrets TESTAGRAM_VAPID_PUBLIC_KEY and TESTAGRAM_VAPID_PRIVATE_KEY; TESTAGRAM_VAPID_SUBJECT is optional and defaults to mailto:admin@testagram.site. Keep the key pair stable across deployments. Android Chrome can use the Web Push path; native Android/Firebase Cloud Messaging is a separate integration and is not claimed active.
- **Direct messages:** member search, conversation inboxes, message history, unread counts and read receipts. New message bodies are AES-GCM encrypted before D1 storage; the Worker decrypts them for the authorized conversation. This is encryption at rest, not device-to-device end-to-end encryption.
- **Curated social graph:** members can create public or private people lists, manage up to 100 accounts per list, and open a focused timeline from matching Blogger author profiles. Public starter packs introduce curated member collections; members can follow the eligible public accounts in a pack in one action. Private profiles remain hidden from public curation unless the viewer already follows them, blocked accounts are filtered, and pack-follow skips private or unavailable accounts. Lists and starter packs are stored in D1; Blogger remains the canonical content source.
- **Private moderation controls:** members can mute accounts without unfollowing or notifying them, and maintain up to 100 private keyword/phrase filters. Muted authors and matching text are filtered from the member's Blogger-backed timeline; these preferences are private D1 records and do not alter public content.
- **Interactive polls:** members can attach a 2–4 option poll to a newly published Blogger post, choose a 1–30 day voting window, view totals and percentages, and change their vote while the poll is open. Poll questions/options and votes are Testagram interaction metadata in D1 keyed to the canonical Blogger post URL; one current vote per account is enforced by a database uniqueness constraint. Polls do not replace Blogger as the canonical post/media store.
- **Answer discussions:** each knowledge answer has a threaded comment area with authenticated posting, author/moderator deletion, mention notifications and notification deep links back to the question. Comments load in one batched request per question, are stored separately from Blogger post comments and cascade when an answer is deleted.
- **Pages, communities and knowledge exchange:** public Pages can be created, followed and updated by their owners/editors; public communities support membership and discussion; Questions & Answers supports questions, answers, answer votes, accepted answers and topic follows through the shared D1 backend.
- **General-audience baseline:** Blogger feed entries with clearly adult/explicit labels or matching text are filtered from discovery. The Worker also rejects obvious explicit terms in new posts, replies, community posts, questions, answers and direct messages. This is a text/label screening layer, not visual image recognition; media still needs human moderation and a real moderation review workflow before the platform can guarantee that every image/video is suitable for all ages.
- **Blogger author profiles:** public author records discovered in the configured feed create profile cards and links to canonical Blogger identity. This feed-derived directory is not a complete Blogger user directory.
- **Decentralized Blogger publishing:** each member connects blogs they own through their own Google authorization and publishes to a selected owned blog. The Worker verifies ownership and indexes eligible public posts from connected member blogs into the shared Testagram feed. The platform editorial account is separate and is never used as a member's publishing destination.
- **Public feed and comments:** Blogger remains canonical for published post content and links. Testagram replies are separate shared social comments stored in D1; Blogger's own comment surface remains accessible from the source post.
- **Media:** Blogger remains the canonical binary host. Testagram sends supported JPEG/PNG/GIF images directly from the device through Blogger's documented Post using email (Mail2Blogger) feature via the member-authorized Gmail API, then reconciles the uniquely marked Blogger draft and verifies the exact Blogger-hosted image before attaching it. JPEG sources up to 12 MB are optimized locally to a 3 MB delivered limit; PNG/GIF must be 3 MB or smaller. Video continues through a metadata-only Blogger draft and Blogger's editor. D1 stores ownership, upload state, provider IDs and metadata only. For registered media, the Worker validates Blogger-hosted URLs and returns no-store redirects; the browser fetches video bytes, byte ranges and seek data directly from the Blogger CDN. The Worker does not relay or persist video binaries. The browser never receives Blogger OAuth credentials or the secret Mail2Blogger address.

## Authentication and deployment checks

The Worker deployment workflow normalizes outer whitespace from the Google OAuth client secret before testing and installing it. It probes Google's token endpoint with an intentionally invalid authorization code: `invalid_grant` confirms Google accepted the client credentials, while `invalid_client` is surfaced as a warning. The workflow then verifies the live Worker health endpoint, Google redirect, configured client ID fingerprint, exact callback URL, PKCE S256, and—when the credentials pass—the callback's Google token-exchange response.

The original encryption root is preserved separately as the Worker secret `APP_CRYPTO_SECRET`. Do not delete or overwrite that secret during OAuth client-secret rotation: it protects session signatures, encrypted Blogger refresh tokens, and encrypted direct messages. OAuth secret rotation updates `BLOGGER_CLIENT_SECRET` without changing the stored encryption root.

The Worker applies hashed per-IP rate limits to OAuth entry points and write APIs. It verifies the Google token audience, issuer, expiry and verified-email claim; session cookies are HttpOnly, Secure and SameSite=Lax. Logout revokes the current session rather than signing out every device.

## Known production boundaries

- Post likes, reposts and replies generate notifications for posts that Testagram itself publishes and records in its Blogger ownership index. Older Blogger posts not yet indexed do not have a reliable Testagram account owner for notification delivery.
- Abuse reports are validated and stored in D1. A moderator-only review console records reviewed/resolved/dismissed decisions and notes. To enable access, add a GitHub Actions repository secret named `TESTAGRAM_MODERATOR_EMAILS` containing one or more comma-separated Google-verified account email addresses. Without that allowlist, the moderation console remains locked.
- The public Blogger discovery source is the shared index of eligible posts from connected member-owned blogs, not a single configured platform blog. Eligible public Fediverse content is integrated through the authenticated Testagram Worker and mixed into the unified feed. Member-owned Blogger publishing and shared cross-member aggregation are part of the current architecture.
- Direct messages are encrypted at rest with a server-held key; they are not end-to-end encrypted between devices.
- Blogger video ingestion remains editor-mediated. Supported image ingestion uses the Gmail-to-Mail2Blogger path; Gmail acceptance is not proof of Blogger storage, and only a provider-verified Blogger asset may be attached. Real authenticated image/video acceptance, production OAuth consent configuration, provider latency, Blogger API quotas and sustained concurrency remain operational constraints that require measured production evidence. Text screening cannot replace visual moderation.

## Security
No OAuth tokens or API secrets are bundled into the client. Publishing is an authenticated GitHub Actions operation. Review workflow permissions and repository access before inviting contributors.


## Media ownership and upload workflow

For supported JPEG/PNG/GIF images, the Testagram composer sends the selected file through authenticated `POST /api/media/upload` to Gmail's documented media-upload URI, addressed only to the member's encrypted Blogger Post using email address. The Worker validates file signatures and ownership, records an idempotent upload job, and reconciles the unique subject marker against Blogger drafts. Gmail acceptance is only a delivery receipt: `GET /api/media/upload-status?key=…` returns a verified asset only after the exact Blogger draft and Blogger-hosted image pass provider verification. JPEG source files up to 12 MB are optimized locally to 3 MB; PNG/GIF must be 3 MB or smaller. Videos use `POST /api/media/upload-session` for metadata-only draft preparation; the member uploads the actual video in Blogger's editor, then returns to synchronize and verify the exact post. D1 stores metadata and stable references only; Blogger stores the binaries. For registered video, the Worker validates the creator-owned reference and resolves native Blogger player tokens with no-store responses; the browser fetches video bytes and byte ranges directly from Blogger's CDN. The Worker never relays or caches video bytes. The Photos & media page retains secure URL registration for existing Blogger-hosted media.


Support and privacy requests: testagramreels@gmail.com


## Testagram Marketplace

The Marketplace uses Cloudflare D1 for seller-owned listings, carts, orders and lifecycle history. Phase 2 adds seller-owned product editing, seller verification requests with moderator review, preference-aware notification creation, a personalized candidate-feed ranking endpoint, delivery event/tracking history, buyer refund requests with moderator decisions, and Safaricom Daraja STK Push initiation/callback reconciliation. Product prices are integer Kenyan shillings and product images remain HTTPS Blogger-hosted URLs. The feed ranking endpoint scores the candidate post keys supplied by the client using follow relationships, recency, reactions, replies, reposts and saved interest; blocked authors are excluded. Notification preferences are stored per account and unread/read state remains server-side.

M-Pesa is deliberately fail-closed until the Cloudflare Worker secrets `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_URL` and `MPESA_CALLBACK_TOKEN` are configured. Set `MPESA_ENV` to `sandbox` for testing or `production` only after Safaricom production approval. The callback URL must include the same high-entropy token configured in `MPESA_CALLBACK_TOKEN`. An STK request is never treated as payment: the callback must match the stored checkout request, amount, phone and receipt, and a Safaricom STK query must confirm success before the payment row is marked paid. Do not manually mark an order paid. Refund requests are workflow records; an approved refund must still be executed through the payment provider and only then marked processed. The first release still limits a cart to one seller per order.

## Creator studio and vertical video

The creator studio offers Quick post, Article/blog, and Video formats. Quick posts can derive their title from the first line; articles require a headline. Draft fields and format are saved locally on the current device. Video posts prioritize videos uploaded directly to the member's Blogger blog; public HTTPS YouTube links remain supported as a secondary publishing option. The Videos route presents a Blogger-first vertical scroll-snap feed (four Blogger videos per secondary-provider item), mounts the focused provider player only when predominantly visible, pauses off-screen native videos, and unmounts embedded players when they leave view. Blogger uploads retain Blogger's native `/video.g` playback engine and documented controls; Testagram owns feed layout, visibility orchestration, attribution and recovery UI. Blogger autoplay is not assumed: browser autoplay policy and Blogger's native player behavior determine when playback can start, and viewers can use the built-in controls. Playback depends on the browser's autoplay policy and the source provider's embed permissions.


### Notifications
Testagram uses one server-owned notification pipeline for follows and follow requests, post likes, comments, @mentions, reposts, direct messages, Q&A answers and accepted answers, Page follows and updates, community joins and posts, and marketplace/payment/delivery/refund/seller-verification events. Each event is recorded in the notification event ledger and materialized into the signed-in user's in-app inbox. Likes are grouped per post in 15-minute windows rather than generating one inbox row per reaction. Notification preferences are account-scoped; unread state is synchronized by authenticated APIs, with the web client refreshing the inbox and unread badges every 15 seconds and when the tab becomes visible. Opening the inbox does not silently mark messages read; users can mark individual items or all items read. Blocked-account activity is excluded from the inbox. This is the in-app delivery channel; external email or browser/mobile push delivery is not claimed as active by this release.


## Continuous integration
Pull requests targeting `main` and pushes to `main` run `.github/workflows/testagram-ci.yml`. The credential-free CI checks frontend and Worker TypeScript, builds the production frontend, and executes the D1 schema in SQLite. It does not deploy production resources.


## GitHub Actions discovery and editorial automation

The `actions-rank` concept is fused into this authoritative repository; no separate automation service or new Testagram API layer is required. The companion [Actions Rank repository](https://github.com/Trendyzima/actions-rank) holds the v52 machine-readable ownership contract and CI guard only; it cannot deploy or run a second Testagram runtime.

- **Trending and hashtag discovery:** the existing Trending and Hashtags screens calculate hashtag and topic suggestions directly from posts already loaded in Testagram. No new Testagram endpoint, separate feed fetcher or data service is required.
- **Editorial publishing:** scheduled GitHub Actions select only human-approved entries from `content/editorial/` and publish through the existing Blogger OAuth integration. The global and publishing-specific switches default OFF.
- **Weekly intelligence:** produces a downloadable operational report from the local editorial publishing ledger.
- **Safety:** no direct D1/SQL/VPS access, no fake engagement, no member impersonation, Nairobi-local publishing windows, daily/category limits, content cooldowns and conservative duplicate reconciliation.

See [Actions Rank integration and operations](docs/ACTIONS_RANK_INTEGRATION.md). To enable publishing, verify the existing Blogger OAuth secrets belong to the clearly identified Testagram Editorial account, approve content explicitly, then set `TESTAGRAM_AUTOMATION_ENABLED` and `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED` in repository Actions Variables. Both remain disabled otherwise.
