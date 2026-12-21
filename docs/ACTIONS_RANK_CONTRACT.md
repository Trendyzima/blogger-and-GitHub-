# Actions Rank integration contract

## Purpose

Actions Rank is Testagram's algorithm intelligence and evaluation centre. Its GitHub Actions workflows evaluate feed quality, semantic relevance, freshness, creator/topic diversity, exposure fatigue and ranking regressions. The live per-member ranking runtime remains in the authoritative application repository, `Trendyzima/blogger-and-GitHub-`. This companion repository owns algorithm evaluation, versioned policy and CI—not a second runtime.

## Component boundaries

| Component | Owns | Must not do |
|---|---|---|
| Testagram frontend | Discovery signals over public posts already loaded in the client | Fetch a second feed or expose private data |
| Main Worker | Authenticated social APIs, Gemini semantic enrichment, immediate per-member live ranking, Blogger ownership verification and Cloudflare D1 authority | Send private member data or delegate live feed latency to Actions |
| Blogger | Canonical public posts and media | Become a source for synthetic member activity |
| GitHub Actions in Testagram repo | Scheduled editorial execution, read-only health, weekly report, CI | Run a VPS, access D1/PostgreSQL, or create a new API |
| This `actions-rank` repository | GitHub Actions ranking evaluations, synthetic benchmarks, aggregate AI-triggered quality runs, integration contract and CI | Host a production frontend, Worker, API, database, member feed, publisher or deployment |

## Discovery signal contract

- Hashtags are derived from Blogger labels on the currently loaded posts.
- Topics use a bounded English, Swahili, French, and Spanish stop-word list plus adjacent title-phrase extraction. This is lightweight text cleanup, not automatic language detection or translation.
- Momentum compares the latest three days with the preceding eleven days.
- Public place trends are derived only from place names explicitly present in public post titles or Blogger labels. They never use GPS, member profile locations, or inferred user location.
- No likes, views, comments, reposts, or other engagement counters are fabricated or used as substitutes for missing data.
- All suggestions route into existing hashtag filtering or unified search.
- Personalized feed ranking remains in the existing Testagram Worker and immediately honors member-specific relationships, preferences, blocks, mutes, privacy and safety. Actions Rank asynchronously evaluates and validates algorithm improvements; it never serves the feed.

## Editorial safety contract

- New items start in `pending_review`.
- Publishing requires a human approval identity and explicit confirmation of the configured Blogger account.
- The global automation switch and editorial publishing switch are separate and default off.
- GitHub Actions runs ranking quality evaluation every ten minutes, on manual dispatch and on bounded AI-generated feed impulses. This is asynchronous evaluation, not a per-request ranking dependency.
- Every attempt is reserved in the committed ledger before the Blogger write.
- A stable marker enables reconciliation. Ambiguous outcomes are never blindly retried.
- Only definite rate-limit rejections may retry, with backoff and the same job identity.
- No production database access, member impersonation, or synthetic engagement.

## Source of truth and release process

- `Trendyzima/blogger-and-GitHub-` is the only repository authorized to deploy the production domains `blueski.top`, `www.blueski.top` and `api.blueski.top`.
- Runtime changes are reviewed and verified there through automation tests, frontend/Worker CI, build, and deployment checks.
- The machine-readable companion contract is maintained in [actions-rank/integration-contract.json](https://github.com/Trendyzima/actions-rank/blob/main/integration-contract.json).
- The companion repository's CI checks ownership and rejects application/Worker/API/database/deployment runtime files.
- This repository remains documentation-and-CI-only. It must never acquire a second publisher, API, database, or production deployment.


## AI-to-Actions-Rank signal loop

Gemini runs only inside Main's authenticated Worker. After a successful public-content topic-annotation batch, Main may send one privacy-minimized `feed-impulse` event to this repository, globally throttled to one event per ten minutes. The payload contains only a signal ID, timestamp, fixed source/type, model alias and aggregate candidate/annotation counts. It never contains post text, topic names, member identifiers, private feed history, engagement history, OAuth credentials or database access. The GitHub Actions evaluation workflow records the signal and runs ranking regressions. Main remains the live ranking authority; GitHub Actions never blocks or delays a user's feed.

To activate event dispatch, configure the Main Worker secret `ACTIONS_RANK_DISPATCH_TOKEN` with a fine-grained GitHub token restricted to `Trendyzima/actions-rank` and the minimum repository `Contents: read and write` permission required by the GitHub repository-dispatch endpoint. Keep the Gemini API key in Main's Worker secret store; never add it to Actions Rank or GitHub Actions. If the dispatch secret is absent or GitHub is unavailable, live feed ranking continues normally and the ten-minute scheduled evaluation remains available.
