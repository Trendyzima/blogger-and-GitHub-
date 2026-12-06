# Actions Rank — fused into the authoritative Testagram repository

The implementation lives in this repository, `Trendyzima/blogger-and-GitHub-`. The separate `actions-rank` repository is a coordination and architecture reference, not a second runtime.

## Architecture and ownership

- **Application and production source of truth:** this repository owns `testagram.site`, `www.testagram.site`, the frontend, existing Worker, D1 schema, Blogger integration, and production deployment workflows.
- **Actions Rank concept:** scheduled editorial operations, local operational reporting, and development/test automation are implemented as GitHub Actions workflows here. They do not run on a VPS.
- **Discovery:** hashtag suggestions and topic momentum are computed in the frontend from the same posts already loaded for the current feed. No additional endpoint, external feed fetcher, or data service is introduced.
- **Personalization:** the existing Worker feed-ranking engine remains authoritative for member-specific ranking, follows, blocks, mutes, and preferences. GitHub Actions does not access private member data.
- **Publishing:** scheduled editorial publishing reuses the existing Blogger OAuth integration and a Git-versioned ledger. It never writes to D1 or calls a new Testagram API.

## Workflows

- `scheduled-editorial.yml`: scheduled curated publishing through Blogger; both global and editorial switches must be explicitly enabled.
- `activity-monitor.yml`: read-only health checks of the local editorial library and publishing ledger.
- `weekly-intelligence.yml`: report artifact generated only from the committed editorial library and ledger; it does not query Blogger or production databases.
- `testagram-automation-tests.yml`: Python safety tests, TypeScript discovery-signal tests, and editorial queue validation.
- `testagram-ci.yml`: frontend/Worker typecheck, build, Web Push security checks, and D1 schema tests.

## Publishing controls

Set repository Actions Variables only after the editorial account has been verified:

- `TESTAGRAM_AUTOMATION_ENABLED=true` — global automation switch.
- `TESTAGRAM_EDITORIAL_PUBLISHING_ENABLED=true` — scheduled Blogger publishing switch.

Both switches are off by default. Existing Blogger secrets must belong to the clearly identified Testagram Editorial Blogger account: `BLOGGER_BLOG_ID`, `BLOGGER_CLIENT_ID`, `BLOGGER_CLIENT_SECRET`, and `BLOGGER_REFRESH_TOKEN`.

New editorial items start as `pending_review`. A human must set `status: approved`, supply `approved_by`, and set `editorial_identity_confirmed: true` only after verifying the Blogger account identity. Current controls include a Nairobi daytime window, daily and category caps, a content cooldown, stable per-job markers, and an append-only-style Git ledger. Ambiguous write outcomes are reconciled and never blindly replayed.

## Rules for the companion repository

The `actions-rank` repository must not grow a duplicate scheduler, API, database connection, VPS deployment, or independent publishing credentials. Its job is to document the integration contract and point contributors to the authoritative implementation. Any runtime change belongs here and must pass this repository's CI.
