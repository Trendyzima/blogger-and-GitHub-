# Transitional Instabox capacity and migration policy

**Purpose:** protect the existing owner-reported Instabox workload while moving every required responsibility into the approved Testagram architecture.

**Status:** planning and read-only assessment. This document does not authorize a deployment, wake, restart, migration, database write, secret rotation or VPS shutdown.

## Architecture boundary

- Target production application/API/identity/authorization/data authority: `Trendyzima/blogger-and-GitHub-` on Cloudflare Workers, Pages and D1.
- Automation, CI and offline ranking evaluation: ephemeral GitHub-hosted Actions runners.
- Public member-owned media: each member's Blogger origin. Do not proxy video bytes through the VPS.
- `Trendyzima/Testagram-backend-`: ninth repository and owner-reported existing Instabox workload/source to inventory and migrate. It is not a target production runtime.
- `Trendyzima/Testagram-data-centre-`: supporting/legacy source pending data and responsibility reconciliation, not a competing runtime.

The VPS is an optional, bounded video-ingestion worker only; it must never become a dependency for login, publishing, federation, verified-feed availability or playback.

## Evidence gap that must be resolved first

The project owner reports that the backend is currently running on Instabox. The backend repository's current README and archived deployment workflows describe the VPS deployment as retired, and the old deployment jobs are guarded/disabled. GitHub source cannot establish the actual live host state.

Before changing anything, an authorized operator must record:
- provider machine ID/name, plan limits, region, state, uptime and provider CPU/RAM/disk/bandwidth quotas;
- running processes, containers, image digests, restart/OOM counts, exposed ports and listening sockets;
- deployed repository commit and configuration revision for each process;
- PostgreSQL version, database names/sizes, table/row counts, active connections, replication/backup state and migration level;
- volumes, object-storage buckets, upload paths, queues, cron jobs, webhooks, mail delivery, federation outbox and notification workers;
- DNS, reverse-proxy routes, external consumers, health checks and every secret *name/reference* (never secret values);
- recent CPU, memory, disk, inode, network, I/O and queue-depth trends, including peak periods.

Do not infer that a service is unused because its workflow or README says it is retired. Conversely, do not assume it is active without live host evidence.

## Free-tier suitability decision

The free-tier quota is provider-specific and is not available in GitHub source. Therefore no one can honestly certify that the current plan is sufficient until the machine plan and live telemetry are inspected.

Use this conservative decision rule for any temporary single-node Go API + PostgreSQL bridge:

- **Provisional floor:** 2 vCPU, 2 GiB RAM and 25 GiB SSD-backed storage, with reliable off-machine backups. This is a minimum assessment threshold for a small, low-traffic bridge—not a performance or availability guarantee.
- If the actual plan is below that floor, do not run the full API and PostgreSQL workload together on it. Reduce it to a read-only/diagnostic bridge or migrate the database and application responsibilities to approved managed services.
- Never attempt to fit the historical multi-service Compose stack onto a free-tier machine. The archived stack includes API, PostgreSQL, object storage, admin, media/cache, proxy, metrics, Prometheus, Alertmanager, Grafana and other services; it has no demonstrated free-tier capacity envelope.
- Do not run Docker builds, CI, ranking containers, AI inference, video transcoding, HLS/DASH packaging, media byte proxying, object-storage replication or heavyweight monitoring on this machine.
- Do not run a keep-alive probe or automated wake/resume loop to defeat provider idle-pause or maximum-runtime policies.

### Resource guardrails

These are conservative operational tripwires for the temporary bridge, not provider guarantees:

| Resource | Normal operating target | Action threshold |
|---|---:|---|
| RAM | Keep at least 25% available | At/above 80% used: shed noncritical work; at/above 90% or OOM: stop optional workloads and investigate |
| CPU | 15-minute average below 60% | Sustained above 80%: reduce concurrency/background work and investigate |
| Disk capacity | Below 70% used | At/above 75%: stop growth-producing jobs; at/above 85%: emergency cleanup only after backup and owner review |
| Inodes | Below 70% used | At/above 80%: rotate/remove only verified disposable files |
| Database connections | Small bounded pool; start assessment at 20 total app connections | Pool saturation or connection spikes: shed/retry with backoff; never increase blindly |
| Logs | Bounded size and retention; rotate locally | Any unbounded log growth: disable noisy debug logs and rotate safely |
| Queues | Bounded depth, age and retry count | Growing backlog: pause low-priority producers; dead-letter poison jobs |

For a machine that does not meet the provisional floor, these percentages do not make an undersized host safe. Avoid swapping as a normal capacity strategy; sustained swap or OOM activity is a migration trigger.

### Minimal transitional workload

Only retain a service after its live dependency and consumer are proven:
1. one API process, if it still serves a required consumer;
2. PostgreSQL only while a verified, required dataset still depends on it;
3. one minimal TLS reverse proxy only if a live route still requires it.

Everything else should be disabled only after inventory confirms it is not needed and its data/job responsibility has a tested destination. Do not remove containers, volumes, images, databases or credentials as a cleanup shortcut.

## Read-only host assessment

An authorized operator with an existing shell session may collect a point-in-time snapshot. These commands are diagnostic; they do not prove historical peaks:

```sh
date -Is
uname -a
nproc
free -h
uptime
df -hT
df -i
vmstat 1 5
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
docker stats --no-stream
docker system df
ss -s
```

If `iostat` is already installed, capture disk utilization and latency; do not install packages or alter the machine just to collect the first snapshot. For PostgreSQL, use an existing read-only monitoring role to capture database sizes, active connections, long-running queries and table sizes. Never paste passwords, connection strings, OAuth tokens, API keys or environment dumps into GitHub issues, Actions logs or chat.

Take several snapshots during genuine traffic and compare them with provider-side graphs. A one-time low-utilization snapshot is not evidence of sufficient capacity.

## Exhaustion prevention

- Set bounded application worker/concurrency counts, request body limits, upload limits, database pool sizes, queue depth and retry budgets.
- Use exponential backoff with jitter and idempotency keys for retryable work; prevent duplicate jobs and retry storms.
- Enforce timeouts and cancellation on all outbound calls. Fail closed on authorization/provider uncertainty.
- Keep public video delivery browser-to-Blogger; the VPS discovers/injects metadata only and never relays existing video bytes.
- Rotate logs with size/count caps; set explicit retention for temporary files and job artifacts.
- Monitor disk, inodes, RAM, CPU throttling, OOM kills, restarts, database connections, queue age and provider pause state.
- Keep encrypted backups off the VPS. Verify checksums and perform a restore rehearsal in an isolated target before any cutover.
- Preserve the provider's free-plan sleep/maximum-runtime rules. Cold starts must be tolerated; do not pay with endless wake cycles or keep-alive traffic.
- Do not delete a volume, database, migration or backup until an independently verified destination and restore point exist.

## Responsibility migration and cutover

1. **Inventory:** map every live endpoint, process, scheduled job, table, blob, queue, webhook, email path and external consumer to an owner.
2. **Classify:** keep, replace, migrate, or retire each responsibility. Require a named destination and owner for every kept item.
3. **Contract:** express required APIs/events in `Trendyzima/testagram-api`; Main remains the only production API and authorization authority.
4. **Port:** move request handling and durable product state into Main Worker/D1 or another explicitly approved managed service. Move scheduled/offline orchestration to GitHub Actions only when its execution and retry semantics fit Actions; do not use Actions as a low-latency request server.
5. **Data migration:** take a consistent encrypted backup; export with stable primary keys and ownership references; import idempotently; compare row counts, key sets, checksums and representative records. Preserve member IDs, blog IDs, post IDs, grants and audit history.
6. **Shadow validation:** compare old and new results without double-writing irreversible actions. Verify auth, ownership, privacy, idempotency, pagination, rate limits and failure behavior.
7. **Cutover:** change traffic only through reviewed DNS/route/deployment changes with an explicit rollback window and verified recovery point.
8. **Acceptance:** verify real login/session behavior, member-owned Blogger discovery/publishing, social/feed behavior, notifications, federation and media playback on the new production path. Do not touch working authentication as an unrelated migration step.
9. **Retire:** only after zero required traffic/jobs remain, backups restore successfully, data reconciliation is signed off and production monitoring is healthy may the VPS be decommissioned.

## Acceptance checklist

- [ ] Actual provider plan and quotas recorded.
- [ ] Live host/process/container inventory reconciled against repository source.
- [ ] Resource peaks measured during genuine traffic; guardrails met.
- [ ] Every database, volume, queue, cron, webhook and secret reference has an owner and destination.
- [ ] Encrypted off-host backup checksum verified and restore rehearsal passed.
- [ ] Main/API contracts and all consumers pass CI and integration checks.
- [ ] No private media, member tokens or service credentials leak to public URLs, clients or CI.
- [ ] Production cutover and rollback verified.
- [ ] VPS has no required traffic or state before shutdown.

**Current decision:** capacity and live deployment status are **unverified**. The only approved VPS role is the bounded metadata-only video-ingestion lane defined in [BLOGGER_CLOUDFLARE_VPS_VIDEO_INGESTION.md](BLOGGER_CLOUDFLARE_VPS_VIDEO_INGESTION.md). Do not scale the archived Compose stack onto it, and do not decommission or clean it until the live inventory, quotas, data and acceptance gates pass.
