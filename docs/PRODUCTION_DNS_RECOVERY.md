# Testagram production DNS recovery

## Authoritative topology

Cloudflare is the sole authoritative DNS provider and DNS management control plane for `testagram.site`. No registrar DNS API, registrar-specific credential, child-zone delegation, or secondary DNS provider is part of the production architecture.

- `testagram.site` and `www.testagram.site`: GitHub Pages.
- `api.flixnet.testagram.site`: the `flixnet-api` Cloudflare Worker custom domain in the same full Cloudflare zone.
- `api.testagram.site`: retain only if a separately reviewed application contract requires it; do not silently substitute it for the configured `api.flixnet.testagram.site` endpoint.
- Existing `flixnet-social` D1 database remains unchanged.
- Blogger remains each member's own publishing and media origin.

## Required Cloudflare configuration

The authoritative Cloudflare zone must be an active **full** zone, not a partial/CNAME zone. Its assigned Cloudflare nameservers must be configured at the domain registrar. This is a one-time registrar-level nameserver change; it is not performed by GitHub Actions.

Keep the existing email, DKIM, SPF, DMARC, MX, Resend, R2, and other service records intact. Before switching nameservers, verify that the Cloudflare zone contains the complete DNS inventory required by those services.

The GitHub Pages records are:
- Apex A: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.
- Apex AAAA: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`.
- `www` CNAME: `trendyzima.github.io`.

All GitHub Pages records must be DNS-only (unproxied).

## GitHub Actions

The **Reconcile Testagram DNS in Cloudflare** workflow is audit-only by default. It requires an explicit `apply_changes=true` dispatch to create missing GitHub Pages records. It never changes nameservers, deletes conflicting records, provisions child zones, or modifies unrelated DNS records.

The Worker deployment workflow must reject partial zones and must verify that the publicly authoritative nameservers match the assigned Cloudflare nameservers before any production Worker release.

## Ordered recovery

1. In Cloudflare, confirm `testagram.site` is configured as a full zone and obtain its two assigned nameservers.
2. Verify the full Cloudflare DNS inventory includes all existing MX, TXT (including DKIM/SPF/DMARC), Resend, R2, Worker, and verification records. Do not switch nameservers with an incomplete zone.
3. Check whether DNSSEC is enabled at the current registrar. If an old DNSSEC DS record is published, disable the old DNSSEC configuration before changing nameservers; a stale DS can make the domain return SERVFAIL after cutover.
4. At the domain registrar, replace the current nameservers with the exact pair assigned by Cloudflare. Do not change individual registrar DNS records; Cloudflare becomes the DNS control plane.
5. Wait until the Cloudflare zone is Active and public NS lookups return only the assigned Cloudflare nameservers. If DNSSEC was disabled for cutover, enable DNSSEC in Cloudflare and publish Cloudflare's new DS values at the registrar only after Cloudflare is authoritative.
6. Verify public apex A/AAAA and `www` CNAME answers, then verify GitHub Pages custom-domain HTTPS.
7. Run the Cloudflare DNS workflow in audit-only mode. Apply only after reviewing its plan; the provided GitHub Pages records already present in the zone should require no changes.
8. Run the Worker workflow in audit-only mode and verify the `api.flixnet.testagram.site` custom domain, routes, D1 binding, and existing Worker state. Production deployment remains separately controlled.

## Safety invariants

- No registrar DNS API, registrar-specific secrets, DNS reconciliation, or child-zone delegation.
- Never remove or overwrite email, verification, DKIM, SPF, DMARC, MX, Resend, R2, or unrelated service records.
- Never create a second D1 database or change the existing `flixnet-social` binding.
- Never change DNS or deploy production from an ordinary main-branch merge.
- Never declare DNS, HTTPS, Worker health, or mobile performance accepted without completed checks and public read-back evidence.

## Acceptance

- Cloudflare is publicly authoritative for `testagram.site`.
- Apex resolves to all four GitHub Pages IPv4 and four IPv6 addresses.
- `www.testagram.site` resolves through the GitHub Pages CNAME.
- Both website hostnames pass trusted HTTPS checks.
- The API Worker custom domain and health checks pass.
- Cold and warm mobile performance measurements are captured after the production release.
