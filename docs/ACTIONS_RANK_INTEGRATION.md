# Actions Rank — fused into the authoritative Testagram repository

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The separate [`actions-rank` repository](https://github.com/Trendyzima/actions-rank) is a companion contract and contributor-check repository, not a second runtime.

## Architecture and ownership

- **Application and production source of truth:** this repository owns `testagram.site`, `www.testagram.site`, the frontend, existing Worker, D1 schema, Blogger integration, and production deployment workflows.
- **Actions Rank concept:** scheduled editorial operations, local operational reporting, discovery ranking, and development/test automation are implemented here. They do not run on a VPS.
- **Discovery:** hashtag suggestions, topic phrases and momentum use loaded Blogger posts plus visible public Fediverse discovery results returned by the authoritative Worker. The Worker limits remote results to public, moderated, trusted actors; the client additionally respects local mutes and topic filters. No external feed fetcher, GPS lookup, or new data service is introduced.
- **Community feed:** the home/explore timeline interleaves Blogger posts with attributed public Fediverse posts in a deterministic two-hour bucket. Followed remote actors receive priority within the remote lane. Remote items link to their original server; Testagram does not copy or republish them. The For You ranker then applies bounded, transparent freshness and affinity signals; Following stays chronological.
- **Social discovery:** Communities have popular/active/newest bounded pages; Questions have popular/newest/unanswered/votes keyset pages with private-community visibility guards. Both directories append unique rows through explicit Load more actions. A sticky right rail on wide desktop surfaces suggested people, questions, communities and pinned timelines.
- **Member-controlled feeds:** up to twelve followed/owned custom feeds can be pinned, reordered and selected as the default. Their arrangement is stored per account in D1, not shared local browser state. The custom feed's topic, keyword, exclude and media rules are applied to eligible Blogger and Fediverse entries.
- **Personalization:** For You uses the bounded frontend ranker over explicit followed authors, followed topics, freshness, trusted personalized Fediverse discovery and capped real engagement. Following remains chronological. The Worker remains authoritative for account access, privacy, follows, blocks, mutes and persisted custom-feed preferences. GitHub Actions does not access private member data.
- **Publishing:** scheduled editorial publishing reuses the existing Blogger OAuth integration and a Git-versioned ledger. It never writes to D1 or calls a new Testagram API.

## Two-hour organic editorial mix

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

The companion repository is [`Trendyzima/actions-rank`](https://github.com/Trendyzima/actions-rank). Its version 11 machine-readable ownership contract is [`integration-contract.json`](https://github.com/Trendyzima/actions-rank/blob/main/integration-contract.json), and its CI rejects duplicate runtime files while verifying the two-hour Blogger/Fediverse feed mixer, personalized For You and chronological Following separation, account-persisted custom-feed arrangements, community/question pagination and private visibility, Blogger-only media metadata with stable idempotent upserts, internal navigation, and Cloudflare byte-range video delivery. It must not gain a separate scheduler, API, database connection, VPS deployment, or independent publishing credentials. Any runtime change belongs here and must pass this repository's CI. Blogger is backend-only: Testagram never sends users to Blogger pages, and video playback is streamed through the Cloudflare Worker with upstream redirects rejected.


## Fediverse protocol ownership

See [`FEDERATION_INTEGRATION.md`](./FEDERATION_INTEGRATION.md) for the ActivityPub contract and production activation gates. `federation` is a protocol library, not a second Worker or database. This repository owns identity, visibility, moderation, inbox/outbox routes, D1 state and delivery. Production federation remains disabled until those runtime pieces are implemented and verified.


## Recursive social conversations (contract version 13)

Testagram's authoritative Worker stores every local reply with both a stable root-comment anchor and an optional immediate parent-reply relationship. The result is an arbitrarily deep conversation tree without a one-level schema restriction. Reply branches are fetched lazily in bounded, timestamp-and-ID keyset pages; the UI exposes each branch's own reply count, relative and absolute timestamps, and moderation-aware controls. Removing a reply removes its visible descendants from the thread while retaining the root conversation and its audit-safe status. The main repository owns D1 schema and migrations, Worker routes, UI and end-to-end tests; Federation remains a protocol library and Actions Rank only validates the integration contract. Existing one-level rows remain root replies during the additive D1 migration.
