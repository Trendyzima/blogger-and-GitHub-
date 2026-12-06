# Actions Rank — fused into the authoritative Testagram repository

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The separate `actions-rank` repository is a reference pointer, not a runtime dependency.

## No new Testagram API layer

- Hashtag and trending suggestions are calculated in the existing frontend from the same public posts already loaded into Testagram. No new endpoint or separate data service is involved.
- Existing Worker feed ranking remains responsible for personalized recommendations, follows, mutes, blocks and member-specific preferences. GitHub Actions does not read private member data or touch D1.
- Scheduled editorial publishing reuses the existing Blogger OAuth publishing integration and Blogger blog. It does not write to Testagram databases.
- GitHub Actions never connects to D1, PostgreSQL, a VPS, or Cloudflare Worker internals.

## Workflows

- `scheduled-editorial.yml`: scheduled curated publishing through the existing Blogger integration, disabled by default.
- `activity-monitor.yml`: read-only health checks of the local editorial library and publishing ledger.
- `weekly-intelligence.yml`: downloadable operational report from the local publishing ledger.
- `testagram-automation-tests.yml`: unit tests and safety checks.
- Existing `testagram-ci.yml` validates frontend, Worker types, Web Push and D1 schema.

## Publishing controls

Set repository Actions Variables:
- `TESTAGRAM_AUTOMATION_ENABLED=true` to enable automation globally.
- `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED=true` to enable scheduled Blogger publishing.

Both are OFF unless explicitly configured. Existing Blogger secrets must belong to the clearly identified Testagram Editorial Blogger account: `BLOGGER_BLOG_ID`, `BLOGGER_CLIENT_ID`, `BLOGGER_CLIENT_SECRET`, `BLOGGER_REFRESH_TOKEN`.

New content begins in `pending_review`. A human must set `status: approved`, provide `approved_by`, and confirm `editorial_identity_confirmed: true` only after verifying the Blogger account identity. The scheduler enforces three posts per Nairobi day, at most one post per category per day, a four-hour minimum gap, an 08:00–21:00 EAT window and a 14-day content cooldown.

A unique per-job marker and Git-versioned ledger prevent duplicate creation. A definite Blogger rate-limit rejection can retry after backoff using the same job marker. Ambiguous network outcomes are reconciled; they are never blindly replayed.

## Discovery and recommendations

The Trending and Hashtags pages calculate global hashtag and topic suggestions from the posts already loaded by the existing app. Signals use repeated labels/title terms and recency, not engagement counts. Clicking a hashtag filters the existing feed; clicking a topic searches existing content. Personalized feed recommendations continue to use the existing Worker algorithm and user preferences.
