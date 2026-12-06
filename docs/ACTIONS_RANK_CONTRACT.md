# Actions Rank integration contract

## Purpose

Actions Rank is Testagram's scheduled automation and discovery initiative. Runtime is fused into the authoritative application repository, `Trendyzima/blogger-and-GitHub-`. This companion repository exists only for its integration contract, contributor documentation, and a CI guard that prevents a second runtime from appearing.

## Component boundaries

| Component | Owns | Must not do |
|---|---|---|
| Testagram frontend | Discovery signals over public posts already loaded in the client | Fetch a second feed or expose private data |
| Existing Worker | Authenticated social APIs and personalized feed ranking | Delegate member-specific ranking to scheduled jobs |
| Blogger | Canonical public posts and media | Become a source for synthetic member activity |
| GitHub Actions in Testagram repo | Scheduled editorial execution, read-only health, weekly report, CI | Run a VPS, access D1/PostgreSQL, or create a new API |
| This `actions-rank` repository | Integration contract, contributor pointer, contract CI | Host a production frontend, Worker, API, database, publisher, or deployment |

## Discovery signal contract

- Hashtags are derived from Blogger labels on the currently loaded posts.
- Topics use a bounded English, Swahili, French, and Spanish stop-word list plus adjacent title-phrase extraction. This is lightweight text cleanup, not automatic language detection or translation.
- Momentum compares the latest three days with the preceding eleven days.
- Public place trends are derived only from place names explicitly present in public post titles or Blogger labels. They never use GPS, member profile locations, or inferred user location.
- No likes, views, comments, reposts, or other engagement counters are fabricated or used as substitutes for missing data.
- All suggestions route into existing hashtag filtering or unified search.
- Personalized feed ranking remains in the existing Testagram Worker and continues to honor member-specific relationships and preferences.

## Editorial safety contract

- New items start in `pending_review`.
- Publishing requires a human approval identity and explicit confirmation of the configured Blogger account.
- The global automation switch and editorial publishing switch are separate and default off.
- The scheduler observes Nairobi local hours, daily/category limits, and a content cooldown.
- Every attempt is reserved in the committed ledger before the Blogger write.
- A stable marker enables reconciliation. Ambiguous outcomes are never blindly retried.
- Only definite rate-limit rejections may retry, with backoff and the same job identity.
- No production database access, member impersonation, or synthetic engagement.

## Source of truth and release process

- `Trendyzima/blogger-and-GitHub-` is the only repository authorized to deploy `testagram.site` and `www.testagram.site`.
- Runtime changes are reviewed and verified there through automation tests, frontend/Worker CI, build, and deployment checks.
- The machine-readable companion contract is maintained in [actions-rank/integration-contract.json](https://github.com/Trendyzima/actions-rank/blob/main/integration-contract.json).
- The companion repository's CI checks ownership and rejects application/Worker/API/database/deployment runtime files.
- This repository remains documentation-and-CI-only. It must never acquire a second publisher, API, database, or production deployment.
