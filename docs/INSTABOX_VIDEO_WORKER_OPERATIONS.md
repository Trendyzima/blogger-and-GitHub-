# InstaBox video-discovery worker operations

## Scope

InstaBox is an optional, temporary metadata-discovery worker. It is not a second Testagram backend. The worker scans public Blogger Atom feeds and submits candidate blog IDs and video-post hints to Main. It downloads zero video bytes and never receives Google OAuth grants.

Main's existing scheduled Blogger sync remains authoritative. The worker only accelerates discovery; stopping it does not stop the public video feed or remove existing D1 catalogue rows.

## Main registration endpoint

- Method/path: POST /api/internal/video-discovery/candidates
- Authentication: dedicated server-side VIDEO_INGESTION_TOKEN bearer secret.
- Request limit: 256 KiB.
- Schema: testagram.video-discovery-candidates.v1.
- Main accepts no owner identity, visibility assertion or authorization decision from the worker.
- Main resolves candidate blog IDs against connected_blogs and oauth_credentials, requires ADMIN/AUTHOR and a public profile, then re-fetches the exact blog through the existing member-owned Blogger grant and sync engine.
- Main's canonical sync validates live/public posts, exact post identity, Blogger video markup, owner and blog relationship, and performs the durable D1 upsert.
- The endpoint processes at most four distinct blog IDs per call. Unmatched, revoked, private or non-writable blogs are ignored.

Set VIDEO_INGESTION_TOKEN as a Cloudflare Worker secret in the Main production/staging environment. Never place the token in wrangler.toml, source code, Flutter, job payloads, InstaBox process arguments or logs. The matching GitHub Actions secret must be provisioned separately by an authorized operator. Do not use the general InstaBox API key as this application bearer token.

## InstaBox one-shot container policy

The worker image runs as UID/GID 10001, has no writable root filesystem requirement, has no persistent volume, and is launched with explicit CPU, memory, PID, tmpfs and wall-clock limits. Use Docker's --rm so the container is removed after the job. Keep only the exact image digest needed for the next run; rotate old image digests through an explicit allowlisted cleanup, never broad volume pruning.

Suggested launch constraints (values must be checked against the actual InstaBox machine capacity before dispatch):
- CPU: at most 1 vCPU
- RAM: at most 512 MiB
- PIDs: at most 64
- /tmp: tmpfs, 64 MiB, noexec/nosuid
- Wall clock: 180 seconds
- Sources: at most 20 per run
- Feed size: 1.2 MB each, 24 MB total
- Concurrent requests: 3
- Video bytes downloaded: 0

Do not run docker system prune --volumes. Cleanup may remove only the worker's own disposable container and explicitly identified old image digest. Persistent volumes, databases, checkpoints and user media are outside cleanup scope.

## Lifecycle

1. Actions Rank creates a unique bounded job and obtains only the public feed URL/blog ID list from an authorized Main-side job source.
2. InstaBox is woken only for the job; no artificial keepalive traffic is permitted.
3. The worker fetches public feed metadata and returns a bounded candidate batch.
4. GitHub Actions submits the batch to Main using VIDEO_INGESTION_TOKEN.
5. Main independently re-fetches and validates the actual Blogger records and writes D1.
6. GitHub Actions records the result and the worker/container exits; InstaBox may idle-pause.
7. On failure, Main's existing five-minute Blogger sync continues to discover new posts. Temporary worker failure never deletes indexed posts.

## Current implementation boundary

The candidate scanner, schema and Main registration route are implemented on the integration branch. Automated CI and cross-repository contract checks must pass before merge. The production secret provisioning, real InstaBox machine dispatch, real member-owned Blogger feed fixtures and live D1/production acceptance have not been performed by this code change.
