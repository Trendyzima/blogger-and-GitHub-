# Actions Rank — fused into the authoritative Testagram repository

**Machine-readable contract version: 85** — Blogger-native editor upload is the primary member-owned video publishing path; YouTube resumable upload is an explicitly optional secondary choice. Public video discovery prioritizes four Blogger videos per secondary-provider item while preserving eligible inventory and both Blogger-native playback modes. Direct Blogger-hosted video files play from the creator's original CDN URL in the browser; the Worker never relays video bytes. Opaque native `video.g` player-token responses are `no-store` and are never cached by the Worker or CDN. The legacy registered-media redirect is compatibility-only and is not used by new feed entries. Version 82's YouTube resumable recovery contract remains intact: selected-file SHA-256 fingerprint, connected member-owned channel, MIME type and complete upload metadata; encrypted resumable session capabilities; made-for-kids preservation; provider processing/public visibility/embeddability verification; and verified attachment to the same member's Blogger post.

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The separate [`actions-rank` repository](https://github.com/Trendyzima/actions-rank) is a companion contract and contributor-check repository, not a second runtime.

## Architecture and ownership

- **Application and production source of truth:** this repository owns `testagram.site`, `www.testagram.site`, the frontend, existing Worker, D1 schema, Blogger integration, and production deployment workflows.
- **Actions Rank concept:** scheduled editorial operations, local operational reporting, discovery ranking, and development/test automation are implemented here. They do not run on a VPS.
- **Discovery:** hashtag suggestions, topic phrases and momentum use loaded Blogger posts plus visible public Fediverse discovery results returned by the authoritative Worker. The Worker limits remote results to public, moderated, trusted actors; the client additionally respects local mutes and topic filters. No external feed fetcher, GPS lookup, or new data service is introduced.
- **Community feed:** the home/explore timeline interleaves Blogger posts with attributed public Fediverse posts in a deterministic 2:1 source rotation on each two-minute active refresh window. Followed remote actors receive priority within the remote lane. Remote items link to their original server; Testagram does not copy or republish them. The For You ranker then applies bounded, transparent freshness and affinity signals; Following stays chronological.
- **Social discovery:** Communities have popular/active/newest bounded pages; Questions have popular/newest/unanswered/votes keyset pages with private-community visibility guards. Both directories append unique rows through explicit Load more actions. A sticky right rail on wide desktop surfaces suggested people, questions, communities and pinned timelines.
- **Member-controlled feeds:** up to twelve followed/owned custom feeds can be pinned, reordered and selected as the default. Their arrangement is stored per account in D1, not shared local browser state. The custom feed's topic, keyword, exclude and media rules are applied to eligible Blogger and Fediverse entries.
- **Personalization:** For You uses the bounded frontend ranker over explicit followed authors, followed topics, freshness, trusted personalized Fediverse discovery and capped real engagement. Following remains chronological. The Worker remains authoritative for account access, privacy, follows, blocks, mutes and persisted custom-feed preferences. GitHub Actions does not access private member data.
- **Publishing:** scheduled editorial publishing reuses the existing Blogger OAuth integration and a Git-versioned ledger. It never writes to D1 or calls a new Testagram API.

## Two-hour organic editorial publishing

`scheduled-editorial.yml` checks the editorial queue every two hours during the Nairobi daytime window (08:17 through 20:17 EAT). The publisher independently enforces a two-hour minimum gap, a maximum of six successful editorial posts per Nairobi calendar day, and a fourteen-day content reuse exclusion.

Selection prefers a category not used in the previous two successful posts. If the approved library is too small to satisfy that preference, it falls back to the remaining eligible items instead of starving the queue. Within the least-recently-used category, the selected item rotates deterministically by Nairobi time slot. GitHub Actions delays do not cause a burst of catch-up posts: the cooldown is checked against actual successful publication time.

This scheduled publisher is separate from the community feed mixer. It publishes only approved original editorial-library items; it never republishes member-authored or remote posts and never fabricates engagement. The community feed mixer only changes the presentation order of already-visible public Blogger and Fediverse items. The Worker remains authoritative for account visibility, moderation, blocks, mutes and personalized follow state.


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

## Companion repository contract

The companion repository is [`Trendyzima/actions-rank`](https://github.com/Trendyzima/actions-rank). Its version 84 machine-readable ownership contract is [`integration-contract.json`](https://github.com/Trendyzima/actions-rank/blob/main/integration-contract.json), and its CI verifies the current two-minute Blogger/Fediverse feed mixer, personalized discovery, community and question access controls, internal navigation, direct browser-to-Blogger CDN byte-range video delivery, no Worker video-byte relay, no-store native player tokens, and the shared Blogger media contract. The contract recognizes direct local JPEG/PNG/GIF image ingestion through the member-authorized Gmail API Mail2Blogger workflow, exact Blogger draft-marker reconciliation and provider-hosted image verification. Video publishing is Blogger-first: the member uploads through their own Blogger native editor and Testagram verifies the native player before attachment. YouTube resumable upload remains an explicitly optional secondary choice with channel/processing verification; both native players remain supported in the unified Android/desktop feeds. The contract requires private media to stay out of public Blogger storage and federation. Version 60 also makes the outgoing Fediverse-media regression mandatory: unimported remote attachments and avatars are not fetched automatically, and only verified Blogger-hosted imports render as local media. Actions Rank remains a read-only contract and validation companion: no separate runtime, scheduler, API, database connection, VPS deployment or independent publishing credentials. Any application runtime change belongs in this authoritative repository and must pass its CI. Blogger remains backend-only: Testagram never sends users to Blogger pages, and direct Blogger video playback stays browser-to-CDN; the Worker only handles control-plane discovery, ownership checks and native player-token resolution.


The current immutable companion pins are Federation `21905ff4f4bac9e3efe37d1a501f0cf425ecb8b3` and Actions Rank `c506e449052ba3734a5a5a77c652c18bd20fa472`. The main repository keeps these exact revisions aligned across package dependencies, lockfile and CI/deployment checkouts.

## Fediverse protocol ownership

See [`FEDERATION_INTEGRATION.md`](./FEDERATION_INTEGRATION.md) for the ActivityPub contract and production activation gates. `federation` is a protocol library, not a second Worker or database. This repository owns identity, visibility, moderation, inbox/outbox routes, D1 state and delivery. Federation remains member-opt-in and bounded while public WebFinger route ownership, live Mastodon/Misskey interoperability, and independent DNS-rebinding validation remain release gates.


## Recursive social conversations (contract version 13)

The authoritative Worker stores each local reply with a stable root-comment anchor and an optional immediate parent-reply relationship. The UI loads each branch lazily in bounded timestamp-and-ID keyset pages, displays branch reply counts and absolute plus relative timestamps, and supports arbitrarily deep reply composition. Deleting a reply removes its visible descendants from the thread and queues the corresponding federated Delete where the reply was exported. The main repository owns D1 schema, migration, Worker routes, moderation and UI; Federation remains a protocol library and Actions Rank only validates this contract. Existing one-level replies remain root replies during the additive migration.


## Gemini intelligence provider

The authoritative Testagram Worker now owns the Gemini integration. Its API key is a Cloudflare Worker secret and must never be placed in frontend variables, repository files or Actions Rank. Gemini creator assistance is explicitly requested by an authenticated creator; Testagram validates the task, rate-limits requests and preserves the user's draft unless the user chooses to apply the returned suggestion. Actions Rank may run provider-contract regression tests but must never receive the API key, user drafts, private feed signals or production database access. Feed enrichment is a later bounded and cached runtime pipeline; the deterministic Testagram ranking engine remains authoritative for feed order, mutes, privacy and safety.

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
