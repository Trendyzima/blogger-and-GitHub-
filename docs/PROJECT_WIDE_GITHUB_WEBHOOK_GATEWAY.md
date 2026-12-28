# Blueski project-wide GitHub webhook gateway

## One endpoint, many event families

The canonical receiver path is `POST /api/webhooks/github` on the existing API Worker (`https://api.blueski.top/api/webhooks/github`). It is one endpoint for the ten-repository project, not one endpoint per event or repository. The current catalogue contains 58 accepted GitHub webhook event names.

## Authenticated intake

- HMAC SHA-256 verification uses the exact raw request bytes and `X-Hub-Signature-256`, before JSON parsing.
- GitHub delivery IDs are unique in D1. Inbox and outbox inserts are idempotent; reusing a delivery ID with a different body digest returns HTTP 409.
- The repository allowlist is the ten named Blueski repositories. Installation-scoped events must identify the Trendyzima account.
- Raw webhook bodies are never stored. The durable record contains a normalized metadata envelope, stable event UUID, and SHA-256 digest only. The exact raw-request digest is carried in the immutable ledger event reference so the ten receipts can be traced back to the signed bytes.
- Payload size is capped at 1 MB. Unsupported events and out-of-scope repositories are rejected.
- `ping` is a signed handshake and does not create a mesh event.

## Durable outbox and ten-node fan-out

The Actions Rank receipt node ID `video-staging` is a control-plane alias for the canonical API-registry repository ID `video-worker` (`Trendyzima/Testagram-backend-`). Do not use control-plane receipt aliases as `producer` values in the platform service-event schema.

The scheduled Worker consumer claims a bounded batch of due rows with two-minute leases and reconciles immutable ledger records and ten independent receipts. It does not dispatch cross-repository GitHub events and does not require a Personal Access Token. Main exposes `GET /api/webhooks/github/outbox/pending`, a read-only, no-store endpoint that returns only event UUIDs, delivery IDs, event names, allowlisted repository names, payload digests, timestamps and correlation IDs. It never returns raw webhook bodies, sender identities, installation details or member data. The Actions Rank poller reads this endpoint on a five-minute schedule and appends events to its own immutable ledger branch using its repository-scoped `GITHUB_TOKEN`.

Actions Rank validates the metadata envelope against the immutable API contract, appends the event to the `testagram-mesh-events` ledger branch, and leaves the ten existing repository-local adapters to poll it. The event's opaque `payload_ref` binds the canonical source-node ID, GitHub delivery ID, GitHub event name, and original raw-body SHA-256 digest; the source-node ID maps to the full repository name in the immutable ten-node registry. The original payload body is never copied to the ledger. Each receiver writes its own acknowledgement to its own `testagram-mesh-acknowledgments` branch, with an event digest calculated over the complete canonical event record. Before marking an outbox row acknowledged, the Worker checks that the ledger event's payload reference matches the D1 metadata and verifies all ten repository identities and event digests. Missing receipts remain pending; a mismatched source, payload digest, or receipt becomes a dead letter.

The receiver runs on the existing five-minute Worker schedule in production. The isolated preview config uses a one-minute schedule to shorten controlled verification. Acknowledged/ignored metadata is retained for 30 days; dead letters and inactive delivery metadata are retained for up to 90 days. Active pending/retry/dispatched work is not deleted by retention cleanup.

## Controlled-test and production gates

The gateway remains disabled unless `GITHUB_WEBHOOK_ENABLED=true` and a `GITHUB_WEBHOOK_SECRET` of at least 32 characters are configured. The outbox consumer requires no GitHub dispatch credential. `BLUESKI_ACTIONS_WEBHOOK_TOKEN` is not used by webhook intake or outbox publication; any retained Worker binding is isolated to the separately managed optional Instabox wake lane.

The Actions Rank poller refuses to publish runtime events unless the canonical API registry is marked `active`; it does not bypass that gate with a production credential. The isolated preview validates the metadata-only poll endpoint against its run-scoped D1 database and does not require a cross-repository token. Production webhook intake remains disabled until explicitly enabled.

No GitHub webhook registration is created or overwritten by this code. Existing hook settings and production secrets are untouched. The preview workflow uses the separate `blueski-preview` D1 database and a distinct workers.dev Worker; it must prove a signed delivery, idempotent duplicate, tamper rejection, delivery-ID conflict rejection and tokenless metadata-only outbox polling. The independent ten-node acknowledgements remain subject to the scheduled Actions Rank receiver and reconciliation workflows before runtime event transport is activated.
