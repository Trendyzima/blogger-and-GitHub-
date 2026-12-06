# Actions Rank integration contract

## Purpose

Actions Rank is the name for Testagram's scheduled automation and discovery intelligence. It is not a standalone service. All runtime implementation is fused into `Trendyzima/blogger-and-GitHub-`.

## Component boundaries

| Component | Owns | Must not do |
|---|---|---|
| Testagram frontend | Discovery signals over posts already loaded in the client | Fetch a second feed or expose private data |
| Existing Worker | Authenticated social APIs and personalized feed ranking | Delegate member-specific ranking to scheduled jobs |
| Blogger | Canonical public posts and media | Become a source for synthetic member activity |
| GitHub Actions | Scheduled editorial execution, read-only health, weekly report, CI | Run a VPS, access D1/PostgreSQL, or create a new API |
| `actions-rank` repository | Integration contract and contributor pointer | Host duplicate production workflows or credentials |

## Discovery signal contract

- Hashtags are derived from Blogger labels on the currently loaded posts.
- Topic terms are derived from unique words in post titles, with stop words and numeric-only terms excluded.
- Hashtag ranking weights recency rather than raw volume alone.
- Topic momentum compares posts from the last three days with the preceding eleven days.
- No likes, views, comments, reposts, or other engagement counters are fabricated or used as substitutes for missing data.
- All suggestions link back into existing hashtag filtering or unified search.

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
- `actions-rank` remains documentation-only. It must never acquire a second publisher, API, database, or production deployment.
