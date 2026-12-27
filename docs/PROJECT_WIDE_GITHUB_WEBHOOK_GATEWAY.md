# Blueski project-wide GitHub webhook gateway

## One endpoint, many event families

The canonical receiver path is `POST /api/webhooks/github` on the existing API Worker (`https://api.blueski.top/api/webhooks/github`). It is one endpoint for the ten-repository project, not one endpoint per event or repository.

The receiver recognizes more than 40 GitHub App event names spanning source changes, pull requests and reviews, CI checks, workflow runs/jobs, deployments, releases, issues/discussions, repository administration, security alerts, and installation lifecycle events. The authoritative list is exported as `GITHUB_WEBHOOK_EVENTS` in `worker/github-webhook.ts`.

## Security and durability

- HMAC SHA-256 verification is performed against the exact raw request bytes before JSON parsing.
- Delivery IDs are unique in D1; inbox and outbox inserts are idempotent.
- The repository allowlist is the ten named Blueski repositories. Installation-level events must identify the Trendyzima account.
- Raw webhook bodies are never stored. Only a normalized metadata envelope and SHA-256 digest are retained.
- Payload size is capped at 1 MB. Unsupported events and out-of-scope repositories are rejected.
- D1 inbox/outbox records make accepted deliveries durable for a separate bounded consumer/reconciliation worker.

## Activation is deliberately gated

The receiver returns 503 unless both `GITHUB_WEBHOOK_ENABLED=true` and a `GITHUB_WEBHOOK_SECRET` of at least 32 characters are configured. This branch does not add or replace secrets, register GitHub hooks, alter existing webhook settings, or enable production delivery.

## Event consumer boundary

This change implements authenticated intake and durable event capture. It does not pretend that outbox records have already been dispatched to the ten repositories. A consumer must claim due rows with leases, perform only allowlisted actions, retry transient failures with backoff, and dead-letter exhausted events. Existing fusion-mesh scheduled reconciliation remains the recovery path until that consumer is implemented and verified.
