# Blueski Fediverse hybrid runtime contract

Status: implementation branch proposal; production queue binding is intentionally not activated by this change.

## Hosting boundary: Cloudflare is supporting, not the federation core

This section supersedes any wording above that could be read as making Cloudflare Queues or Cloudflare D1 the target federation architecture.

### Target responsibilities

- Blueski federation core: ActivityPub semantics, actor identity, authorization, event IDs, durable outbox semantics, idempotency, retries, delivery policy and moderation.
- Blueski internal webhooks: signed, versioned, metadata-only notifications between approved components. They are not GitHub Actions runs and do not replace ActivityPub requests to remote instances.
- GitHub: repository webhooks, immutable source pins, cross-repository CI, contract validation, release automation and low-volume batched operational summaries.
- Cloudflare: optional DNS, WAF/admission controls, short-lived public metadata cache and optional edge acceleration. Optional Queues may only wake a dispatcher; they are not the durable event ledger.
- Primary federation origin and durable federation store: provider-neutral interfaces, hosted independently of Cloudflare. The hosting/storage provider has not yet been selected or provisioned.

### Current-state honesty

The current Main production deployment still executes on Cloudflare Workers and stores federation state/delivery jobs in Cloudflare D1. The existing D1 outbox remains authoritative for the current implementation. Therefore Cloudflare is still a production runtime and persistence dependency today. The target is not achieved until the federation API is moved to an independently hosted origin and its durable store is moved behind a portable non-Cloudflare adapter.

Do not claim that this migration is complete. Do not move the API to the temporary video-ingestion VPS; that machine remains restricted to bounded video staging. Do not use GitHub Actions as the replacement live server: workflows cannot provide a reliable always-on ActivityPub inbox or per-recipient delivery runtime.

### Traffic and free-tier protection

- Do not create one GitHub workflow per ActivityPub event or recipient.
- Do not write every view, like or feed impression to GitHub.
- Batch repository-control notifications and operational metrics.
- Keep edge cache and WAF/rate-limit controls optional; the origin must retain its own authorization, quotas, abuse controls and per-domain backpressure.
- Cloudflare Queue messages remain payload-free wake hints. Queue outage or quota exhaustion falls back to the durable core outbox.
- Do not make D1 a target dependency for high-volume federation state. Keep the current D1 adapter until an independent durable store is selected and tested.
- Never cache authenticated inboxes, private feeds, signing keys, webhook secrets or personal data.
- Before production certification, demonstrate direct-origin ActivityPub inbox and delivery with Cloudflare Worker proxy/cache/queue features disabled.

## Architecture ownership

- `Trendyzima/blogger-and-GitHub-` remains the sole Blueski production runtime and owns actor identity, authorization, D1 persistence, inbox/outbox routes, moderation, delivery state and public domains.
- `Trendyzima/federation` remains the reusable ActivityPub/WebFinger protocol library and conformance suite. It is not a separately deployed service.
- `Trendyzima/actions-rank` remains GitHub Actions control-plane automation, repository integration, immutable event metadata and receiver acknowledgments. It is not the per-post delivery queue and must not become an always-on runtime.
- The other repositories consume versioned contracts according to their existing ownership. No eleventh repository or parallel federation database is introduced.

## Delivery model

D1's existing `federation_delivery_jobs` table remains the durable transactional outbox and sole source of truth. Existing unique activity/inbox constraints, atomic claims, domain rate limits, bounded retries, dead-letter states and retention remain authoritative.

The optional Cloudflare Queue binding is named `FEDERATION_DELIVERY_QUEUE`. Its messages are wake-up hints only:

```json
{ "kind": "federation.delivery.wake", "version": 1 }
```

A wake message MUST NOT contain post text, ActivityPub payloads, member identifiers, inbox URLs, credentials, private keys, Blogger tokens or other personal data. The queue consumer wakes the existing D1 dispatcher; it does not process an independent payload or own delivery state.

Producer ordering is mandatory:

1. Commit the D1 outbox row first.
2. Send a payload-free queue wake hint only after a newly inserted row (or a committed fan-out batch).
3. If Queue send fails, do not fail the local post/follow operation and do not delete the D1 row.
4. Keep the existing scheduled D1 dispatcher as a recovery path. Queue delivery is an acceleration mechanism, never the only delivery mechanism.
5. Use D1 conditional claims so concurrent scheduled and Queue consumers cannot send the same job concurrently.
6. A full 25-job dispatch batch may emit another wake hint to continue bounded draining.

## GitHub's role

GitHub webhooks, repository dispatches and Actions coordinate cross-repository contracts, CI, release gates, audit evidence and metadata-only acknowledgments. They are not invoked once per ActivityPub recipient and are not required for live follows, posts, replies, likes, boosts or deletes. No new webhook endpoint is registered and no existing endpoint/configuration is overwritten by this proposal.

## Cloudflare binding rollout

The Worker source accepts an optional `FEDERATION_DELIVERY_QUEUE` binding. This branch deliberately does not add a Wrangler queue producer/consumer declaration or claim that a Queue exists. Provision the queue and dead-letter queue, inspect their actual names and account configuration, and only then add the exact Wrangler bindings in a separate reviewed infrastructure change.

Suggested names (not provisioned by this branch):

- `blueski-federation-delivery`
- `blueski-federation-delivery-dlq`

The final Wrangler configuration must use a producer binding named `FEDERATION_DELIVERY_QUEUE` and a consumer for the same queue, with bounded batch size, timeout, retry count and dead-letter routing. Do not enable a configuration that references resources that have not been created and verified.

## Safety and data boundaries

- Federation remains opt-in and exports only explicitly public content.
- Actor IDs remain immutable and are not derived from Blogger blog IDs or email addresses.
- Blogger remains each member's canonical publishing/media origin. Queue messages never carry media bytes or Blogger capability URLs.
- Existing registered accounts and their data are not migrated, imported, rewritten or re-keyed.
- Remote inbox URLs remain HTTPS-only and are validated by the existing SSRF defenses.
- Queue failures, quota exhaustion or consumer outages degrade to the existing D1 scheduled dispatcher; local publishing remains available.
- The temporary VPS remains limited to its separately authorized video-ingestion staging role.

## Acceptance criteria

1. D1 outbox insertion occurs before Queue send.
2. Duplicate activity/inbox insertion does not emit duplicate wake messages.
3. Queue messages contain only the versioned wake envelope.
4. Queue send failure leaves the D1 job pending and does not fail local publishing.
5. Queue consumer and scheduled dispatcher share the same atomic D1 claim path.
6. A full dispatch batch schedules another wake without moving payloads into Queue.
7. Invalid Queue messages are acknowledged without invoking delivery.
8. Existing signed delivery, HTTP Signature fallback, domain limits, retries and dead-letter behavior remain green.
9. Live Mastodon interoperability is tested separately; a successful unit test or Queue wake is not production federation certification.
10. No production Queue resource, webhook endpoint, secret, route, DNS record or deployment is changed by this source-only proposal.
