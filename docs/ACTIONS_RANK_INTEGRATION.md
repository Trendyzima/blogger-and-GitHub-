# Actions Rank — fused into the authoritative Testagram repository

**Machine-readable contract version: 111** — the only Testagram-authored video destination is each member's own Blogger blog. Members upload video through Blogger's native editor; Main synchronizes and verifies the exact owner-scoped post before publishing. Direct verified Blogger CDN files use native HTML5/Android playback with byte-range support; opaque Blogger `video.g` tokens remain in Blogger's own player. YouTube/Vimeo upload, embed and playback fallbacks are disabled. Optional read-only external metadata never becomes Testagram-authored media. Main does not relay video bytes; tokenized native-player responses are `no-store` and never enter Worker or CDN caches.

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The separate [`actions-rank` repository](https://github.com/Trendyzima/actions-rank) is a companion contract and contributor-check repository, not a second runtime.

## Optional bounded Blogger video discovery (v96)

The separate repository-nine VPS worker is optional, metadata-only and disabled until its reviewed Tunnel, Access, HMAC and Main-owned D1 prerequisites are configured. Main owns the durable admission budget (six jobs per rolling hour, 30-minute per-blog cooldown), the 500-row/four-hour D1 candidate queue, and exact Blogger ownership/publication revalidation. Verification runs in batches of ten, concurrency five, with five-second request timeouts. The worker's independent hard ceiling is 12 jobs/hour, 15-minute per-blog cooldown, one concurrent job, 10 MiB/100-file scratch envelope and four-hour maximum TTL; it deletes its manifest after Main durably acknowledges the D1 queue commit. It never stores video bytes, credentials, private content or playback URLs. Blogger remains the durable media origin, and ingestion outages defer only new discovery.


## Architecture and ownership

- **Application and production source of truth:** this repository owns `blueski.top`, `www.blueski.top`, `api.blueski.top`, the frontend, existing Worker, D1 schema, Blogger integration, and production deployment workflows.
- **Actions Rank concept:** scheduled editorial operations, local operational reporting, discovery ranking, and development/test automation are implemented here. They do not run on a VPS.
- **Discovery:** hashtag suggestions, topic phrases and momentum use loaded Blogger posts plus visible public Fediverse discovery results returned by the authoritative Worker. The Worker limits remote results to public, moderated, trusted actors; the client additionally respects local mutes and topic filters. No external feed fetcher, GPS lookup, or new data service is introduced.
- **Unified community feed:** the home/explore timeline merges eligible Blogger and attributed public Fediverse posts into one candidate inventory without a fixed provider ratio. Text, image and native video posts are classified for presentation but compete in the same For You ranking pass. Provider identity is attribution, not a reserved lane. The ranker applies freshness, explicit follows, topic affinity, capped real engagement, creator/topic diversity, exposure cooldown, member feedback and duplicate suppression. Following remains strictly chronological; remote items retain attribution and link to their original server.
- **Social discovery:** Communities have popular/active/newest bounded pages; Questions have popular/newest/unanswered/votes keyset pages with private-community visibility guards. Both directories append unique rows through explicit Load more actions. A sticky right rail on wide desktop surfaces suggested people, questions, communities and pinned timelines.
- **Member-controlled feeds:** up to twelve followed/owned custom feeds can be pinned, reordered and selected as the default. Their arrangement is stored per account in D1, not shared local browser state. The custom feed's topic, keyword, exclude and media rules are applied to eligible Blogger and Fediverse entries.
- **Personalization:** For You uses the bounded deterministic Main ranker over explicit followed authors, prioritized creators, followed/saved topics, freshness, cached Gemini public-content subjects, reading/watch signals, capped real engagement and exposure fatigue. Creator/topic diversity and canonical/near-duplicate suppression protect the lead. Following is chronological. The Worker remains authoritative for account access, privacy, follows, blocks, mutes and persisted custom-feed preferences. GitHub Actions evaluates quality asynchronously and never accesses private member data.
- **Publishing:** scheduled editorial publishing reuses the existing Blogger OAuth integration and a Git-versioned ledger. It never writes to D1 or calls a new Testagram API.

## Two-hour organic editorial publishing

`scheduled-editorial.yml` checks the editorial queue every two hours during the Nairobi daytime window (08:17 through 20:17 EAT). The publisher independently enforces a two-hour minimum gap, a maximum of six successful editorial posts per Nairobi calendar day, and a fourteen-day content reuse exclusion.

Selection prefers a category not used in the previous two successful posts. If the approved library is too small to satisfy that preference, it falls back to the remaining eligible items instead of starving the queue. Within the least-recently-used category, the selected item rotates deterministically by Nairobi time slot. GitHub Actions delays do not cause a burst of catch-up posts: the cooldown is checked against actual successful publication time.

This scheduled publisher is separate from the community feed mixer. It publishes only approved original editorial-library items; it never republishes member-authored or remote posts and never fabricates engagement. The community feed mixer combines already-visible public Blogger and Fediverse items into a provider-neutral candidate pool; the For You ranker determines relevance order. The Worker remains authoritative for account visibility, moderation, blocks, mutes and personalized follow state.


## Workflows

- `scheduled-editorial.yml`: two-hour scheduled curated publishing through Blogger; both global and editorial switches must be explicitly enabled.
- `activity-monitor.yml`: read-only health checks of the local editorial library and publishing ledger.
- `weekly-intelligence.yml`: report artifact generated only from the committed editorial library and ledger; it does not query Blogger or production databases.
- `testagram-automation-tests.yml`: Python safety tests, discovery-signal tests, organic feed-mixing regression tests, and editorial queue validation.
- `testagram-ci.yml`: frontend/Worker typecheck, build, discovery and organic feed-mixing tests, Web Push security checks, and D1 schema tests.

## Publishing controls

Set repository Actions Variables only after the editorial account has been verified:

- `TESTAGRAM_AUTOMATION_ENABLED=true` — global automation switch.
- `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED=true` — scheduled Blogger publishing switch.

Both switches are off by default. Existing Blogger secrets must belong to the clearly identified Testagram Editorial Blogger account: `BLOGGER_BLOG_ID`, `BLOGGER_CLIENT_ID`, `BLOGGER_CLIENT_SECRET`, and `BLOGGER_REFRESH_TOKEN`.

New editorial items start as `pending_review`. A human must set `status: approved`, supply `approved_by`, and set `editorial_identity_confirmed: true` only after verifying the Blogger account identity. Current controls include a Nairobi daytime window, daily/category limits, a content cooldown, stable per-job markers, and a Git-versioned ledger. Ambiguous write outcomes are reconciled and never blindly replayed.

## Unified mixed-feed algorithm and AI boundary

The primary Home/For You experience is content-type neutral: eligible text, image and native video posts are ranked together with eligible public federated conversations. No fixed Blogger/Fediverse or media-type ratio is imposed. Gemini receives bounded public post metadata for semantic subject annotation only; it cannot choose final order, infer sensitive traits, override privacy/moderation, or publish. Main validates and caches the annotations and remains the live ranking authority. After a cache-miss annotation batch, Main may send Actions Rank a globally throttled aggregate-only event (candidate and annotation counts, timestamp, fixed event/source and model alias). Actions Rank uses GitHub Actions to run deterministic ranking, mixed-media and provider-neutrality regressions every ten minutes and on valid AI-triggered events. It has no production database or member feed access, and it is never on the feed request path.

## Companion repository contract

The companion repository is [`Trendyzima/actions-rank`](https://github.com/Trendyzima/actions-rank). Its version 99 machine-readable ownership contract is [`integration-contract.json`](https://github.com/Trendyzima/actions-rank/blob/8015d4af04001efc93e66c8a902962974beecc46/integration-contract.json), and its CI verifies the current two-minute Blogger/Fediverse feed mixer, personalized discovery, community and question access controls, internal navigation, direct browser-to-Blogger CDN byte-range video delivery, no Worker video-byte relay, no-store native player tokens, and the shared Blogger media contract. The contract recognizes direct local JPEG/PNG/GIF image ingestion through the member-authorized Gmail API Mail2Blogger workflow, exact Blogger draft-marker reconciliation and provider-hosted image verification. Video publishing is Blogger-first: the member uploads through their own Blogger native editor and Testagram verifies the native player before attachment. YouTube/Vimeo uploads, embeds and playback fallbacks are disabled. Optional read-only external metadata discovery cannot become Testagram-authored media or a playback dependency. The contract requires private media to stay out of public Blogger storage and federation. Version 60 also makes the outgoing Fediverse-media regression mandatory: unimported remote attachments and avatars are not fetched automatically, and only verified Blogger-hosted imports render as local media. Actions Rank remains a read-only contract and validation companion: no separate runtime, scheduler, API, database connection, VPS deployment or independent publishing credentials. Any application runtime change belongs in this authoritative repository and must pass its CI. Blogger remains backend-only: Testagram never sends users to Blogger pages, and direct Blogger video playback stays browser-to-CDN; the Worker only handles control-plane discovery, ownership checks and native player-token resolution.


The current immutable companion pins are Federation `2029e9f90b5f6f3f39cececf1650f2f8622a1786` and Actions Rank v108 `5260623af0871ba1f3452540efcbd20c9fb42cd4`. Main CI checks out these exact immutable revisions; Actions Rank remains a read-only validation companion.

## Fediverse protocol ownership

See [`FEDERATION_INTEGRATION.md`](./FEDERATION_INTEGRATION.md) for the ActivityPub contract and production activation gates. `federation` is a protocol library, not a second Worker or database. This repository owns identity, visibility, moderation, inbox/outbox routes, D1 state and delivery. Federation remains member-opt-in and bounded while public WebFinger route ownership, live Mastodon/Misskey interoperability, and independent DNS-rebinding validation remain release gates.


## Recursive social conversations (contract version 13)

The authoritative Worker stores each local reply with a stable root-comment anchor and an optional immediate parent-reply relationship. The UI loads each branch lazily in bounded timestamp-and-ID keyset pages, displays branch reply counts and absolute plus relative timestamps, and supports arbitrarily deep reply composition. Deleting a reply removes its visible descendants from the thread and queues the corresponding federated Delete where the reply was exported. The main repository owns D1 schema, migration, Worker routes, moderation and UI; Federation remains a protocol library and Actions Rank only validates this contract. Existing one-level replies remain root replies during the additive migration.


## Gemini intelligence provider

The authoritative Testagram Worker now owns the Gemini integration. Its API key is a Cloudflare Worker secret and must never be placed in frontend variables, repository files or Actions Rank. Gemini creator assistance is explicitly requested by an authenticated creator; Testagram validates the task, rate-limits requests and preserves the user's draft unless the user chooses to apply the returned suggestion. Actions Rank may run provider-contract regression tests but must never receive the API key, user drafts, private feed signals or production database access. Feed enrichment is a later bounded and cached runtime pipeline; the deterministic Testagram ranking engine remains authoritative for feed order, mutes, privacy and safety.

## Unified mixed-media For You ranking (contract version 91)

The primary For You inventory is a single mixed social stream: eligible text posts, image posts, native videos, replies and public conversations compete through the shared Testagram ranking policy. Content type and provider remain attribution/context, not separate default feed lanes or fixed ranking quotas. A member's explicit media preference may add a bounded affinity signal, but the default feed does not impose a media/provider ratio. Creator/topic diversity, freshness, followed creators/topics, meaningful public engagement, negative feedback and exposure cooldown continue to shape ordering.

Video discovery uses the same deterministic ranker as the other feed objects. Blogger ownership remains mandatory for Testagram-authored publishing and native playback; this ranking policy does not enable third-party upload or player dependencies. Latest stays strictly chronological across eligible sources, and Following stays relationship-scoped and chronological.

Gemini contributes bounded, cached semantic topic annotations as weak ranking evidence. It never chooses the final order, receives private feed histories, or overrides user controls, privacy or safety. Main remains the live ranking authority; Actions Rank validates the mixed-media contract asynchronously through GitHub Actions.

## Gemini integration and adaptive feed quality

Gemini runs behind the authenticated Testagram Worker boundary. It enriches public post metadata with bounded semantic topic labels so the For You ranker can connect related subjects even when creators use different wording. It does not receive private reading histories, choose final feed order, override mutes, publish posts, or moderate accounts. The application combines those semantic hints with recent visible exposures, reading duration, creator/topic repetition, freshness and user feedback. Time-windowed topic velocity highlights emerging conversations from distinct public Blogger and federated posts. Refresh inserts unseen content while preserving the reader's visible anchor; Following remains chronological.


## Live federation interoperability gate (Actions Rank v63)

The pinned v61 contract requires a manually triggered, read-only live smoke workflow that checks Testagram API health, WebFinger JRD negotiation and host-bound subjects, NodeInfo 2.0, Mastodon and Misskey actor discovery, resolver parity, and inbox rejection of invalid media types and unsigned activities. It does not perform follows or publishing and has no Cloudflare credentials. The public apex WebFinger route remains behind its separate reviewed legacy-Worker handoff gate.


## Signed federation lifecycle gate (Actions Rank v63)

The v62 contract requires the in-memory SQLite D1 lifecycle regression in main CI and before a manual Worker deployment. It verifies RSA-signed inbound and outbound Follow/Accept/Undo flows, duplicate suppression, authorized actor fetches, and a 503 retry without production network or data access.


## Additive deployment gate preservation (Actions Rank v63)

The v63 contract retains every existing Worker deployment and D1 migration check while adding the signed federation lifecycle test to both main CI and manual deployment preflight. Existing Pages follow-state, universal identity and Blogger media-upload requirements remain enforced.


## Contract v64 — verified Fediverse media and NodeInfo

The Actions Rank companion contract now requires owner-scoped Fediverse media import status to return the original source URL and verified Blogger URL. The current federated card must immediately promote only a verified Blogger-hosted copy, preserve the source URL for attribution, and keep unverified remote media from loading automatically. NodeInfo 2.0 identity and aggregate-privacy regressions are also mandatory in the cross-repository integration workflow. The v63 signed federation lifecycle and manual Worker deployment safeguards remain required.


YouTube source synchronization is a metadata-only external provider. The main Worker owns member OAuth, D1 metadata, refresh, privacy and source-aware feed serialization. Federation owns only ActivityStreams Video link serialization. Actions Rank v70 owns source-aware indexing/ranking policy and CI contracts; it does not own the runtime, OAuth tokens or audiovisual storage. The existing feed renderer remains unchanged.


## Actions Rank v91 — provider-neutral mixed-media ranking and Gemini event bridge

Gemini runs inside the authenticated Main Worker and enriches only public post metadata with semantic subjects. After a successful cache-miss annotation batch, Main may dispatch a bounded `ai_topic_batch` signal to Actions Rank. The signal contains only a stable signal ID, timestamp, fixed source/type, model alias and aggregate candidate/annotation counts. It contains no post text, topic names, member IDs, private reading history, engagement history, profile attributes, OAuth tokens or database access.

Actions Rank receives the signal through GitHub `repository_dispatch` and starts the ten-minute feed-quality evaluation workflow immediately. The same workflow remains available on its ten-minute schedule and through manual `workflow_dispatch`. It runs relevance, freshness, creator/topic diversity, exposure fatigue, resurfacing, chronological Following and Federation regressions, then records an Actions run summary. GitHub Actions never serves the member's feed or delays feed delivery. Main's Worker remains the immediate per-member ranking authority and enforces blocks, mutes, privacy and safety before any result is returned.

To activate event-triggered runs, configure the optional Cloudflare Worker secret `ACTIONS_RANK_DISPATCH_TOKEN` using a fine-grained token restricted to `Trendyzima/actions-rank` with only repository Contents read/write permission required by the `repository_dispatch` endpoint. Keep `GEMINI_API_KEY` exclusively in Main's Worker secret store. Missing credentials or GitHub dispatch failures do not interrupt live ranking; scheduled Actions Rank evaluations continue.


## Community feed cadence and Actions Rank ownership

Main's Community feed is refreshed as an active, visibility-aware experience. While a supported feed surface is visible, Main advances its feed-mix window on a two-minute cadence and refreshes the feed when that window changes; returning to a visible tab also synchronizes the window. The reader's current anchor is preserved while newly eligible posts are mixed into the feed. The two-minute active refresh window is a client freshness cadence, not a promise that a GitHub Actions job serves or ranks each reader's live feed.

Main remains responsible for the immediate per-member Community feed: fetching creator-owned Blogger posts and opted-in federated candidates, applying account preferences, chronological Following, freshness, relevance, creator/topic diversity, exposure fatigue, blocks, mutes, privacy and safety, and returning the result through the existing runtime. Gemini assistance and bounded public-post semantic annotations run through Main's authenticated Worker boundary; private reading history and member secrets are not sent to Actions Rank.

Actions Rank is the companion algorithm-evaluation and automation organ. GitHub Actions runs its scheduled, manual and event-triggered evaluations, checks the versioned integration contract, and reports feed-quality regressions. It does not become a second application runtime, API, database, always-on service or VPS. Its evaluations inform reviewed ranking improvements; GitHub Actions does not sit in the synchronous feed-delivery path.

The Social Desk Notifications column is independently refreshed through Main's existing authenticated `/api/notifications` endpoint while the Desk is visible, with a 30-second refresh interval and a refresh on visibility restoration. This notification cadence is separate from the Community feed's two-minute active refresh window.


## Repository nine VPS boundary

Actions Rank does not run on or depend on a VPS. The separately scoped repository-nine ingestion worker may stage only short-lived Blogger feed metadata for Main; it does not store video bytes or participate in ranking, federation, identity, or feed delivery. Main remains the sole production runtime and validates every candidate before D1 promotion. The VPS has a four-hour maximum metadata TTL and deletes accepted items immediately after Main acknowledges durable D1 acceptance.


## Federated media: remote-origin by default

Remote ActivityPub attachments remain on their originating instance and are represented in Main by an HTTPS source reference plus bounded display metadata. The unified feed and Federation panel load remote images/video/audio only after an explicit viewer action; the browser requests the original host directly. Blueski does not mirror or proxy these media bytes. The only exception is a member-initiated, rights-confirmed copy into that member's own Blogger blog. ActivityPub payloads remain standard and are not wrapped in a Blueski-only media format.
