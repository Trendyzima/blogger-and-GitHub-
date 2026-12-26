# Blueski Cloudflare deployment contract

**Authoritative configuration:** `wrangler.toml` and `.github/workflows/deploy-worker.yml` in this repository. Older Testagram/Flixnet instructions are not production instructions for Blueski.

## Production topology

- Main Worker: `blueski-api`, entry point `worker/index.ts`.
- API hostname: `api.blueski.top`.
- Website domains: `blueski.top` and `www.blueski.top`; the website hosting/redirect configuration is managed separately from the API Worker.
- Cloudflare is the sole DNS control plane and sole authoritative DNS provider for `blueski.top`; registrar delegation must be independently verified before activation.
- Federation discovery routes: only the explicit `/.well-known/webfinger*` and `/.well-known/nodeinfo*` routes on `blueski.top`.
- Production metadata database: `blueski-core`, binding `DB`.
- Isolated preview database: `blueski-preview`, used only by the Cloudflare Worker Preview configuration.
- Blogger publishing: each member publishes through their own connected Blogger blog. There is no single central member-media Blogger account.

Do not restore `testagram.site`, `flixnet-social`, or the former InstaBox API topology as the Blueski production configuration. Do not migrate, import, copy or repurpose existing registered accounts or their data.

## Media and storage boundary

- Public creator photos and supported Blogger-native videos are stored by the creator's own Blogger account.
- D1 stores structured metadata and provider references only: ownership, blog/post IDs, media URL, MIME, size, fingerprints, verification state and lifecycle timestamps.
- The `media_assets.storage_provider` constraint is `blogger`; the table has no BLOB field.
- The Worker redirects verified public media to Blogger; it does not proxy or persist the media bytes.
- The Main production Worker configuration must not add R2 buckets, KV namespaces, Durable Objects, Queues or Workflows for public media or GitHub event delivery.
- Private messages and identity evidence are not public Blogger content. Keep them behind their dedicated private authorization contracts; never make private content public to avoid storage costs.
- See [Cloudflare resource budget and media ownership](docs/architecture/cloudflare-resource-budget.md) for current limits, retention and cost controls.

## Configurations that are not production storage origins

- `wrangler.blueski.toml` is a separate optional staging Worker configuration. It has no D1 binding and is not used by the standard production deployment workflow. Do not attach production domains to it.
- `cdn-/cloudflare/wrangler.toml` is explicitly archived legacy routing. Do not deploy it or attach its old `testagram.site` routes.
- `Testagram-data-centre-/cloudflare/media-worker` is documented as a legacy R2 Worker fixture and is not a public media delivery path.
- Other Cloudflare Workers in supporting/legacy repositories must not be assumed to be part of the new Blueski production topology. Reconcile and approve each service separately before deploying it.

## GitHub Actions secrets and Worker secrets

The authoritative repository uses its own GitHub Actions secrets for Cloudflare deployment. Keep `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the same authorized Cloudflare account. Grant only the minimum required access for the `blueski.top` zone, Worker scripts and the existing `blueski-core` D1 database. DNS changes require Zone `DNS Edit`, scoped to the Blueski zone; never grant unrelated zone access or broad account permissions.

Worker secrets are configured by name only in deployment checks; their values must never be printed or committed. Required application secrets include the stable `APP_CRYPTO_SECRET` and the member OAuth/provider credentials needed by the Worker. Do not derive the encryption root from a Google OAuth client secret.

## Deployment and migration safeguards

- A normal push to `main` does not mutate production Cloudflare resources.
- Production Worker deployment and D1 schema changes are available only through the explicitly dispatched deployment workflow and its separate approval inputs.
- The bounded metadata-retention indexes have their own `apply_bounded_metadata_retention` input. It applies additive indexes only; it does not delete records, migrate accounts or deploy the Worker.
- The production D1 database is not initialized by adopting an old database. The new `blueski-core` schema is initialized independently.
- Preview configuration uses `blueski-preview`; never point preview bindings at `blueski-core`.
- Do not provision a new Cloudflare storage product or database without a measured requirement, retention plan and cost ceiling.

## Operational checks

Before an explicitly approved production release:

1. Verify the token and account ID resolve to the same Cloudflare account that owns `blueski.top`.
2. Verify `blueski-core` exists in that account and that the schema audit matches the committed schema.
3. Verify preview uses only `blueski-preview`.
4. Verify no public-media R2/KV/Queue/DO binding has been introduced.
5. Verify Blogger media references resolve to the member's own connected blog and only verified assets are attachable.
6. Verify production routes and HTTPS against `api.blueski.top`; do not infer DNS activation from a successful Worker build.
7. Review D1 rows read/written/storage, Worker requests/CPU, Blogger API quota and GitHub Actions minutes before increasing workload.

A green GitHub build proves code/build compatibility; it does not prove registrar delegation, DNS activation, production deployment or live Blogger media acceptance.
