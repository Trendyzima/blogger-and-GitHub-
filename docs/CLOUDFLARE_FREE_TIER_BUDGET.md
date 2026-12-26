# Blueski Cloudflare free-tier efficiency policy

Blueski is designed to keep Cloudflare usage metadata-only and comfortably below published Workers and D1 allowances. Blogger stores public creator media; Cloudflare does not store media binaries. These are internal operating targets, not a guarantee that any provider's free tier will remain unchanged. These are operating targets, not a guarantee: actual usage depends on visitors, feed refreshes, media traffic, Federation activity, and abuse.

## Current Cloudflare Free allowances

Check the current official limits before every major release because Cloudflare can change plan terms:

- Workers Free: 100,000 requests/day and 10 ms CPU time per invocation.
- D1 Free: 5 million rows read/day, 100,000 rows written/day, 5 GB total account storage, up to 10 databases and 500 MB maximum per database.
- Workers Free: up to five Cron Triggers per account.

Sources:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/

## Runtime budget policy

Use a conservative internal target of no more than half the included daily allowance during normal operation:

| Meter | Included Free allowance | Testagram operating target |
| --- | ---: | ---: |
| Worker requests | 100,000/day | 50,000/day |
| D1 rows read | 5,000,000/day | 2,500,000/day |
| D1 rows written | 100,000/day | 50,000/day |
| D1 stored data (account) | 5 GB | 1 GB maximum |
| Production D1 (`blueski-core`) | 500 MB/database | 350 MB maximum |
| Preview D1 (`blueski-preview`) | 500 MB/database | 50 MB maximum |

The targets leave headroom for traffic spikes, federation bursts, moderation, and recovery work. They are not enforced caps until account-level usage alerts and limits are configured.

## Scheduled work

The API Worker has one Cron Trigger, not a collection of per-feature Workers.

- D1-backed due-work processing runs every five minutes instead of every minute. This reduces scheduled invocations from 1,440 to 288 per day (80% fewer) while keeping background work reasonably fresh. It is not a Cloudflare Queues dependency.
- Terminal media-upload metadata retention cleanup runs once daily at 00:00 UTC.
- YouTube API metadata retention cleanup runs once daily at 00:00 UTC, while due channel synchronization remains hourly per connected channel.
- Blogger public-post ingestion is incremental and bounded to four creator blogs per tick; it resumes pagination instead of crawling every connected blog on every request.
- YouTube channel synchronization is bounded to two due channels per tick and does not download video bytes.
- Federation and push delivery remain queued, bounded, and retryable. A five-minute scheduler cadence is a throughput/cost trade-off; it is not a real-time delivery guarantee.

The daily sweep gate is deterministic and tested. A scheduled timestamp that is invalid must never trigger destructive retention cleanup.

## Browser refresh cadence

The main application avoids rapid background polling:
- Public topic trends refresh every five minutes, only while the page is visible.
- Home/feed source mixing refreshes on a ten-minute window while the relevant feed is open.
- Video inventory refreshes at most every ten minutes while the Videos page is visible, and refreshes sooner when the page becomes visible after a long absence.
- Pending Blogger upload verification checks every 30 seconds and stops when the upload sessions settle.
- Feed-learning updates are trailing-debounced for 30 seconds; exposure data is retained locally between syncs.

Navigation, explicit refresh, search submission, publishing, messaging, and other user actions remain event-driven. These intervals are cost controls, not a removal of user-triggered refresh.

## Other Cloudflare Worker in the project

The supporting `Trendyzima/Testagram-backend-` repository contains a separate legacy inbound bounce-email Worker. It has no Cron Trigger: it is invoked only when Cloudflare Email Routing receives a bounce message. Its per-delivery Durable Object persists and retries that actual bounce delivery, with a 1 MiB raw DSN limit, up to 14 days of retry and 30-day dead-letter retention. This is not the Blueski public-media path and must not be deployed as a new Blueski dependency without a separate storage/cost review. Durable Object requests and storage still count against the account's allowance when real bounce events occur.

## Data and request efficiency rules

1. Blogger remains each creator's canonical public publishing/media store. Do not mirror Blogger media into R2, KV, Durable Objects or D1.
2. Keep video bytes on their source platforms. Prefer native YouTube embeds and Blogger-hosted video playback; do not proxy whole video files through the Worker unless a feature genuinely requires it.
3. Cache only public, non-personalized responses. Never edge-cache sessions, OAuth callbacks, private profiles, inboxes, messages, account settings, or private media.
4. Preserve pagination and small bounded page sizes. Avoid loading full feeds, full profiles, or all notification history at once.
5. Use D1 indexes and narrow projections. Avoid SELECT * for hot paths and avoid unbounded recursive queries.
6. Use batch writes for related mutations and avoid writing unchanged records. The Blogger ownership index upsert now skips unchanged owner/title rows; the public-post crawl marker is still updated so deletion reconciliation remains correct.
7. Use edge rate-limit bindings for admission control; do not write a D1 rate-limit row for every public request.
8. Keep external API refreshes behind due-time checks, leases, bounded batches, timeouts, and exponential backoff.
9. Do not poll from the browser every few seconds for data that can be loaded on navigation, refreshed on user action, or delivered through Web Push.
10. Never disable security checks, ownership checks, privacy rules, federation signatures, or delivery idempotency to save quota.

The authoritative resource and storage inventory is in [Cloudflare resource budget and media ownership](architecture/cloudflare-resource-budget.md). Main's production configuration contains exactly two D1 databases: `blueski-core` and isolated `blueski-preview`; it introduces no R2, KV, Durable Object, Queue or Workflow binding for public media or GitHub event automation. GitHub Actions runs only repository-level control-plane checks, never per-member activity.

## Release verification

Before deployment:
- Run `npm run test:cloudflare-free-tier`.
- Run typecheck, build, D1 schema validation, federation tests, and browser acceptance.
- Inspect the deployed Worker Cron Trigger and bindings.
- Confirm exactly `blueski-core` and isolated `blueski-preview` are configured; verify the production database ID and any individually approved additive indexes against the authoritative production configuration.
- Confirm no public-media R2/KV/Queue/DO binding or per-user GitHub Actions dispatch has been introduced.

After deployment:
- Inspect Workers requests, CPU time, errors, subrequests, and Cron execution outcomes.
- Inspect D1 rows read, rows written, storage, query latency, and failed queries.
- Compare daily usage against the half-quota operating targets.
- If usage rises unexpectedly, identify the hot route or scheduled job before changing quotas or disabling features.

## Important boundary

A green build cannot prove that an account is below Cloudflare's Free limits. The linked Cloudflare dashboard is the source of truth for actual account usage. No production deployment, database migration, DNS change, or Cloudflare account setting change is performed by this policy commit.
