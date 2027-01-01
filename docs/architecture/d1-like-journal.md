# D1-primary write-continuity journal

## Current implementation and activation status

Main remains the sole identity, authorization, Blogger-ownership, privacy and D1-write authority. The separate Backend journal now has source-level support for exactly three idempotent operations: `reaction.set.v1`, `blogger.blogs.reconcile.v1` and `blogger.blog.sync.v1`.

This is **not operational failover**. `D1_JOURNAL_ENABLED` remains unset/false; the D1 migration has not been applied; the private Access path has not been configured; production journal secrets have not been provisioned; and no VPS journal deployment or route activation has been performed. Keep the feature disabled until every deployment gate below is verified. No DNS change is required or authorized.

The Backend Compose source now describes a private internal-network journal behind a continuity gateway. That source configuration is not evidence that a VPS, tunnel route, Access policy or journal service is active.

## Allowlisted operations

- `reaction.set.v1`: desired Like/Unlike state after Main authenticates the member and checks current post visibility.
- `blogger.blogs.reconcile.v1`: verified member-owned Blogger metadata or Main-encrypted refresh-token ciphertext for first-time linking. The VPS cannot decrypt the ciphertext; Main revalidates the Google subject and blog ownership.
- `blogger.blog.sync.v1`: actor ID, verified Google subject and numeric member-owned blog ID only. Main re-fetches canonical content from that member's own Blogger blog after D1 recovers.

No raw SQL, arbitrary writes, account/session changes, payment, moderation, ownership transfer, plaintext OAuth tokens, post bodies or media bytes are accepted.

## Request and network path

1. Main authenticates the member and checks current ownership, privacy and authorization using the existing D1 authority.
2. Main attempts the canonical D1 transaction first.
3. Only a narrowly classified D1 write-capacity/quota failure may invoke continuity, and only when `D1_JOURNAL_ENABLED=true` and the separate Access/HMAC credentials and private route have been explicitly configured.
4. Main sends a signed request to the approved `https://ingest.blueski.top/v1/journal/*` path. The existing named tunnel continues to target the loopback-bound continuity gateway at `127.0.0.1:8788`; the gateway dispatches only the approved journal paths to the journal container.
5. The journal binds to loopback by default. The root Compose may explicitly set `D1_JOURNAL_ALLOW_PRIVATE_NETWORK_BIND=true` to permit `0.0.0.0:8791` **only** inside the dedicated `d1-journal-private` internal Docker network. The journal has no published host port. Only the continuity gateway joins that private network; the tunnel and video worker do not connect to the journal directly.
6. The journal durably persists the bounded, authenticated command before returning HTTP 202. The response means pending acceptance, not that D1 has committed the operation.
7. Main leases commands in sequence, checks the durable applied-command ledger, revalidates current authorization, applies the desired state idempotently and acknowledges only after the D1 transaction succeeds.
8. A crash after D1 commit but before journal acknowledgement is safe because the D1 command ID prevents duplicate application. Deterministic event IDs prevent duplicate notification delivery.

If authentication or authorization reads fail, Main does not accept an unverified command. This is bounded write continuity, not identity or read failover.

## Authentication, limits and retention

- Separate Cloudflare Access service-token pairs and separate HMAC-SHA256 keys for D1 journal and video ingestion.
- HMAC covers canonical method, exact path, timestamp, one-use nonce and exact request-body digest.
- Maximum request body: 64 KiB.
- Maximum journal state: 16 MiB.
- Maximum retained commands: 1,000.
- Command TTL: 24 hours; terminal-record retention: seven days.
- Lease duration: two minutes.
- Maximum retained nonces: 2,000; nonce retention: ten minutes; timestamp skew: five minutes.
- Bounded persistent state, fsync-backed acceptance, idempotency, expiry and fail-closed admission.
- The journal never connects to D1 or executes SQL.

## Deployment gates

1. Review and apply only `worker/migrations/20261227_d1_like_journal.sql` through the existing operator-approved migration process.
2. Build and stage the standalone journal and continuity-gateway images with a dedicated persistent volume and independently scoped HMAC/Access secrets.
3. Verify the journal has no host-published port, is attached only to the internal `d1-journal-private` network, and is reachable there only by the continuity gateway. Preserve the existing video-ingestion route and loopback gateway binding.
4. Configure the Access-protected `ingest.blueski.top/v1/journal/*` path to the continuity gateway, not directly to the journal. Verify the existing video-ingestion route remains intact. No new DNS hostname is needed.
5. Verify the exact account-specific D1 write-capacity error classifier; do not broaden it based on generic D1 failures.
6. Fault-inject all three operations in staging: ordered replay, duplicate replay, acknowledgement recovery, authorization revalidation, nonce replay rejection, expiry, restart recovery and failback.
7. Enable `D1_JOURNAL_ENABLED` only after every gate passes and production ownership/authorization remains in Main.

No production Worker deployment, D1 migration, secret mutation, DNS/tunnel change, VPS deployment or user-data modification is performed by this source/documentation work.