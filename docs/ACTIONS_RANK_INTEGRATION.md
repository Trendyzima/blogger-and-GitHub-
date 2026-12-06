# Actions Rank — fused into the authoritative Testagram repository

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The `actions-rank` repository is not a runtime dependency and no separate automation service is deployed.

## No new Testagram API layer

- Discovery reads the existing public Blogger feed and emits a static JSON asset during a GitHub Actions deployment.
- The existing frontend consumes that static asset; it does not call a new Testagram endpoint.
- Scheduled editorial publishing reuses the repository's existing Blogger OAuth secrets and canonical Blogger publishing integration.
- Existing Worker feed ranking, user relationships, mutes, blocks, notifications and D1-owned state remain in the existing Worker. No new routes or database access are added by the Actions jobs.
- GitHub Actions never connects to D1, PostgreSQL, a VPS, or Cloudflare Worker internals.

## Workflows

- `refresh-discovery.yml`: scheduled public-feed analysis, static frontend build and GitHub Pages deployment.
- `scheduled-editorial.yml`: scheduled curated publishing through Blogger, disabled by default.
- `weekly-intelligence.yml`: a downloadable report artifact.
- `testagram-automation-tests.yml`: unit tests and safety checks.
- Existing `testagram-ci.yml` validates frontend, Worker types, Web Push and D1 schema.

## Publishing controls

Set repository Actions Variables:
- `TESTAGRAM_AUTOMATION_ENABLED=true` to enable automation globally.
- `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED=true` to enable scheduled Blogger publishing.

Both are OFF unless explicitly configured. Set the existing Blogger secrets only when they belong to the Testagram Editorial Blogger account: `BLOGGER_BLOG_ID`, `BLOGGER_CLIENT_ID`, `BLOGGER_CLIENT_SECRET`, `BLOGGER_REFRESH_TOKEN`.

New content begins in `pending_review`. A human must approve it and confirm the editorial identity before it can be scheduled. The script enforces three posts per Nairobi day, at most one post per category per day, a four-hour minimum gap, an 08:00–21:00 EAT window and a 14-day content cooldown. Each publishing slot receives a unique marker, and the daily ceiling is counted in Nairobi local time. It never creates artificial likes, comments, reposts, views or followers.

An ambiguous Blogger write is reconciled by a unique content marker. The workflow will not blindly retry an uncertain write. Check the Blogger dashboard and the Git-versioned ledger before manually resolving it.

## Discovery methodology

The scheduled workflow fetches the public Blogger JSON feed, counts public post labels and title terms, applies a recency decay and generates `public/discovery/trending.json` as a build artifact. It does not use private member activity, scrape private profiles, or invent engagement. The discovery panel displays trending hashtags and rising title topics in the existing Trending and Hashtags pages.
