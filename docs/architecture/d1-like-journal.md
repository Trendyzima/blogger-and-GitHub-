# D1-primary Like/Unlike continuity journal

## Current implementation status

The source implementation now exists in Main Worker code (worker/d1-journal.ts plus the D1 replay path) and the isolated backend journal service (cmd/d1-journal). This is **not operational failover**: D1_JOURNAL_ENABLED is unset/false, the private ingest.blueski.top/v1/journal/* path is not configured, no journal HMAC or Access secrets have been provisioned, and the service is not part of the approved root Compose runtime. No DNS or production route has been changed. Keep it disabled until the migration, private ingress, account-specific D1 capacity classifier and staging fault-injection gates below are verified.


**Enablement gate:** keep the source-only implementation disabled until the D1 migration, private VPS ingress and account-specific quota error evidence are verified.

## One operation only

The first allowlisted command is `reaction.set.v1`, carrying only:
- stable command ID
- actor ID
- post key
- desired boolean Like state
- creation and expiry timestamps
- payload digest

It is not raw SQL, a general write queue, a second reaction store, or a general-purpose VPS API.

## Request path

1. Main Worker validates the existing member session against D1.
2. It rechecks that the target post is visible to the member, including private-account follow and block rules.
3. It attempts the canonical D1 reaction + engagement-version transaction first.
4. Only an explicitly classified D1 write-quota/capacity error can invoke the journal, and only when `D1_JOURNAL_ENABLED=true` plus the separate endpoint, HMAC and Cloudflare Access credentials are configured.
5. The journal durably persists the signed command before returning HTTP 202. The API response says `pending: true`; it does not claim D1 has committed the Like/Unlike.
6. Worker scheduled processing leases commands in sequence, verifies the payload digest, rechecks actor existence and current post visibility, and applies the desired state plus the D1 command-id ledger in one D1 batch.
7. It acknowledges the journal only after the D1 batch succeeds. A crash after D1 commit but before acknowledgement is safe: the D1 command ID makes the replay idempotent.
8. Like notification delivery uses a deterministic event ID, so retrying a committed command does not duplicate the notification.

## Ordering and semantics

The journal leases commands in sequence and only one lease is active. Desired-state commands are applied in order, so a queued Like followed by a queued Unlike ends in the requested final state. Repeated identical commands do not create duplicate reactions; notification is emitted only for the transition from unliked to liked.

D1 reads are still required for session authentication and authorization. If those reads fail, the Worker does not accept an unverified command. This is write continuity, not identity or read failover.

## Explicit limits

- Only Like/Unlike is supported.
- No account creation, login, OAuth, follows, boosts, comments, payments, moderation, ownership or deletion commands.
- Journal command TTL: 24 hours.
- Journal payload: at most 8 KiB; durable state: 1 MiB; at most 1,000 retained command records.
- Journal uses its own HMAC secret and Cloudflare Access service token, separate from the video-ingestion credentials.
- The journal service binds to loopback and requires a separately reviewed private ingress path.
- Existing video-ingestion service and Compose deployment are not modified by this change.

## Deployment gates

Before enabling the feature flag:
1. Review and apply only `worker/migrations/20261227_d1_like_journal.sql` through the existing explicit operator-approved migration process.
2. Build and stage the standalone `cmd/d1-journal` image with a dedicated persistent volume and a new independent HMAC secret.
3. Configure a private path route for `https://ingest.blueski.top/v1/journal/*` to the journal's loopback listener. The current video-ingestion route must remain intact. No DNS change is needed, but the path route has not been configured by this code change.
4. Verify the actual Cloudflare D1 write-quota/capacity error text in the target account. The Worker classifier is intentionally narrow; do not broaden it based on generic D1 errors.
5. Fault-inject one Like and one Unlike in a non-production/staging environment; prove accepted-pending response, ordered replay, duplicate replay, notification idempotency, expiry, authorization revalidation, and recovery.
6. Enable `D1_JOURNAL_ENABLED` only after all gates pass.

No production Worker deployment, D1 migration, secret mutation, DNS/tunnel change, VPS deployment, or user-data modification is performed by this source branch.
