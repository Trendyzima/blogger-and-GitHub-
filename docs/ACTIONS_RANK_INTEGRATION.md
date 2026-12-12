# Actions Rank — fused into the authoritative Testagram repository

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

The companion repository is [`Trendyzima/actions-rank`](https://github.com/Trendyzima/actions-rank). Its version 51 machine-readable ownership contract is [`integration-contract.json`](https://github.com/Trendyzima/actions-rank/blob/main/integration-contract.json), and its CI rejects duplicate runtime files while verifying the two-minute Blogger/Fediverse feed mixer, personalized For You and chronological Following separation, account-persisted custom-feed arrangements, community/question pagination and private visibility, Blogger-only media metadata with stable idempotent upserts, internal navigation, and Cloudflare byte-range video delivery. It must not gain a separate scheduler, API, database connection, VPS deployment, or independent publishing credentials. Version 51 additionally requires the shared Blogger media picker across profile avatars/covers, post composer, public community discussions, media library, Marketplace and Page branding; owner-scoped asset-ID verification; and private-community rejection of public Blogger attachments. Version 50 required the profile-avatar verification regression. Version 49 recorded the shared metadata-only Blogger media orchestrator for avatars, posts and threaded replies. The v51 contract standardizes the Blogger-native editor handoff as the supported public-media ingestion boundary: Testagram prepares the draft, the member uploads through Blogger's supported editor/app, and Testagram synchronizes and verifies the resulting asset. This is a documented provider limitation, not a Testagram binary-upload capability. The shared picker is now required in the post composer, public community discussions, profile, media library, Marketplace and Page branding. Private communities reject public Blogger media; private-message attachments remain on their separate encrypted path. The backend-only navigation policy remains authoritative. The v49 contract additionally guards the X-style Explore, Trending, News, Sports and Entertainment category navigation and its real-content filtering regression. Any runtime change belongs here and must pass this repository's CI. Testagram does not force navigation into Blogger or deep-link into private editor pages. Members independently use Blogger's supported app/editor for binary ingestion, then return to Testagram for synchronization. Video playback is streamed through the Cloudflare Worker with upstream redirects rejected.


## Fediverse protocol ownership

See [`FEDERATION_INTEGRATION.md`](./FEDERATION_INTEGRATION.md) for the ActivityPub contract and production activation gates. `federation` is a protocol library, not a second Worker or database. This repository owns identity, visibility, moderation, inbox/outbox routes, D1 state and delivery. Federation remains member-opt-in and bounded while public WebFinger route ownership, live Mastodon/Misskey interoperability, and independent DNS-rebinding validation remain release gates.


## Recursive social conversations (contract version 13)

The authoritative Worker stores each local reply with a stable root-comment anchor and an optional immediate parent-reply relationship. The UI loads each branch lazily in bounded timestamp-and-ID keyset pages, displays branch reply counts and absolute plus relative timestamps, and supports arbitrarily deep reply composition. Deleting a reply removes its visible descendants from the thread and queues the corresponding federated Delete where the reply was exported. The main repository owns D1 schema, migration, Worker routes, moderation and UI; Federation remains a protocol library and Actions Rank only validates this contract. Existing one-level replies remain root replies during the additive migration.


## Gemini intelligence provider

The authoritative Testagram Worker now owns the Gemini integration. Its API key is a Cloudflare Worker secret and must never be placed in frontend variables, repository files or Actions Rank. Gemini creator assistance is explicitly requested by an authenticated creator; Testagram validates the task, rate-limits requests and preserves the user's draft unless the user chooses to apply the returned suggestion. Actions Rank may run provider-contract regression tests but must never receive the API key, user drafts, private feed signals or production database access. Feed enrichment is a later bounded and cached runtime pipeline; the deterministic Testagram ranking engine remains authoritative for feed order, mutes, privacy and safety.

## Gemini integration and adaptive feed quality

Gemini runs behind the authenticated Testagram Worker boundary. It enriches public post metadata with bounded semantic topic labels so the For You ranker can connect related subjects even when creators use different wording. It does not receive private reading histories, choose final feed order, override mutes, publish posts, or moderate accounts. The application combines those semantic hints with recent visible exposures, reading duration, creator/topic repetition, freshness and user feedback. Time-windowed topic velocity highlights emerging conversations from distinct public Blogger and federated posts. Refresh inserts unseen content while preserving the reader's visible anchor; Following remains chronological.


## Shared Blogger media contract v52

The three-repository contract now distinguishes supported image and video ingestion. Images use the member-authorized Gmail `gmail.send` scope and Blogger's documented Mail2Blogger feature; the Worker accepts bounded multipart files, sends an RFC 822 message to the member's encrypted Blogger address, reconciles the unique draft marker and verifies the exact Blogger-hosted asset. Gmail acceptance alone is never media success. JPEG sources up to 12 MB are optimized to a 3 MB delivery limit; PNG/GIF remain unconverted and must be 3 MB or smaller. Pending upload keys are persisted per owner/blog/purpose and reconciled after reload before retrying an uncertain send. Video remains a metadata-only draft plus the member's upload in Blogger's editor. D1 stores encrypted provider credentials, ownership and media metadata only; Blogger remains the permanent binary host. Public Blogger media is rejected in private communities and is never used for private messages or encrypted attachments. The federation package consumes only verified public media references and never fetches or re-hosts binaries.

The companion Actions Rank contract is pinned at immutable contract v52; federation is pinned at `59bc9480c21627077bac28d77a8ea5eee66a6db3`. Neither companion repository owns a production runtime or media store. Production acceptance remains gated on a real Gmail OAuth `gmail.send` grant, enabled Gmail API, Blogger draft-mode configuration and real Android/desktop upload verification.
