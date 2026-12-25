# Testagram production DNS recovery

## Authoritative topology

Cloudflare is the sole authoritative DNS provider and DNS management control plane for the public website and API domain `blueski.top`. No registrar DNS API, registrar-specific credential, child-zone delegation, or secondary DNS provider is part of the production architecture.

- `blueski.top` and `www.blueski.top`: the Testagram frontend, built and deployed from GitHub Pages by `Trendyzima/blogger-and-GitHub-`.
- `api.blueski.top`: the existing `flixnet-api` Cloudflare Worker custom domain, deployed in the active `blueski.top` zone. Google sign-in and optional read-only YouTube OAuth callbacks use this host.
- `blueski.top` is the sole canonical public website and Fediverse handle domain (`@handle@blueski.top`). The Main Cloudflare Worker serves the canonical WebFinger and NodeInfo routes on `blueski.top` and the API-host discovery endpoints on `api.blueski.top`. `testagram.site` is retired as a canonical website, API, and handle namespace; do not advertise `@handle@testagram.site` or restore it as a production identity origin. Preserve unrelated legacy email/verification records only where they remain required.
- Existing `flixnet-social` D1 database remains unchanged.
- Blogger remains each member's own publishing and media origin.

## Required Cloudflare configuration

The `blueski.top` Cloudflare zone must be an active **full** zone, not a partial/CNAME zone. Its assigned Cloudflare nameservers must match the public delegation. The observed public nameservers are:

- `ernest.ns.cloudflare.com`
- `melody.ns.cloudflare.com`

The repository's audit workflow must confirm these are exactly the nameservers assigned to the active `blueski.top` zone before any record changes. Nameserver changes are performed only at the registrar if required; the workflow never changes delegation.

Keep existing email, DKIM, SPF, DMARC, MX, Resend, R2, Worker, verification, and other service records intact in their respective zones. Before applying a DNS plan, inspect the complete zone inventory.

The GitHub Pages records for `blueski.top` are:

- Apex A: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
- Apex AAAA: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`.
- `www` CNAME: `trendyzima.github.io`.

All GitHub Pages records must be DNS-only (unproxied). The reconciliation workflow can remove stale A/AAAA/CNAME records only at the exact `blueski.top` apex and `www.blueski.top` names, then create the GitHub Pages records. This is required to retire the observed Vercel routes. It never deletes MX, TXT, CAA, NS, Worker/API subdomains, or any other unrelated records. The plan is audit-only by default and requires explicit `apply_changes=true`; it refuses duplicate desired records and verifies all nine resulting records are unique and DNS-only.

## GitHub Actions

The **Reconcile Blueski DNS in Cloudflare** workflow is audit-only by default. It requires an explicit `apply_changes=true` dispatch to create missing GitHub Pages records. Its target is exclusively the `blueski.top` zone.

The **Deploy Testagram API** workflow validates the active `blueski.top` zone and the `api.blueski.top` custom domain. It remains a separately approved manual Worker release.

## Ordered recovery

1. In Cloudflare, confirm `blueski.top` is configured as an active full zone and that its assigned nameservers are exactly `ernest.ns.cloudflare.com` and `melody.ns.cloudflare.com`.
2. Confirm the Cloudflare account used by the DNS reconciliation workflow owns the `blueski.top` zone. The Worker and Pages releases both use the active `blueski.top` zone. Verify that `blueski.top/.well-known/webfinger` and `blueski.top/.well-known/nodeinfo` route to the Main Worker; `api.blueski.top` remains the API and actor-document origin.
3. Verify the full `blueski.top` DNS inventory includes any existing MX, TXT (including DKIM/SPF/DMARC), Resend, R2, and verification records. Do not remove unrelated records.
4. Check DNSSEC delegation. If a stale DS record causes validation failures, resolve it through the registrar and Cloudflare's current DNSSEC instructions; do not guess DS values.
5. Confirm public NS answers match the Cloudflare zone's assigned nameservers.
6. Run **Reconcile Blueski DNS in Cloudflare** in audit-only mode. Review the plan, including any exact apex/www A/AAAA/CNAME records marked for replacement; apply only after confirming those are the retired Vercel website routes.
7. Set the GitHub Pages custom domain to `blueski.top` in repository Settings → Pages. The deployment workflow publishes `CNAME` in the Pages artifact and verifies that the Pages API reports `blueski.top`.
8. Wait for certificate provisioning. Enforce HTTPS only after GitHub reports an approved certificate.
9. Run the Worker workflow in audit-only mode and verify the `api.blueski.top` custom domain, routes, D1 binding, OAuth callbacks and Worker state. Production Worker deployment remains separately controlled.
10. Verify `https://blueski.top`, `https://www.blueski.top`, the API health endpoint, critical frontend assets, and cold/warm mobile performance after deployment.

## Safety invariants

- No registrar DNS API, registrar-specific secrets, DNS reconciliation outside Cloudflare, or child-zone delegation.
- Never remove or overwrite email, verification, DKIM, SPF, DMARC, MX, Resend, R2, Worker, or unrelated service records.
- Never create a second D1 database or change the existing `flixnet-social` binding.
- Keep the API custom domain at `api.blueski.top` and keep its Google/YouTube callbacks aligned with the active Google OAuth client.
- Never declare DNS, HTTPS, Worker health, or mobile performance accepted without completed checks and public read-back evidence.

## Acceptance

- Cloudflare is publicly authoritative for `blueski.top`.
- Apex resolves to the four GitHub Pages IPv4 and four IPv6 addresses.
- `www.blueski.top` resolves through the GitHub Pages CNAME.
- GitHub Pages reports `blueski.top` as its custom domain.
- Both website hostnames pass trusted HTTPS checks and canonical redirection.
- The frontend's CORS policy and Worker `APP_ORIGIN` accept `https://blueski.top` (and the canonical `www` alias) only.
- The `api.blueski.top` Worker custom domain, health checks and shared creator-owned public-post feed pass. Canonical `@handle@blueski.top` WebFinger discovery resolves through the Main Worker; `testagram.site` is not advertised as a canonical handle domain.
- Cold and warm mobile performance measurements are captured after the production release.
