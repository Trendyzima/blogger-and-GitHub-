# Testagram production DNS recovery

## Intended topology

Keep `testagram.site` authoritative DNS at Spaceship. Do not replace the parent domain's nameservers.

- `testagram.site` and `www.testagram.site`: GitHub Pages.
- `api.flixnet.testagram.site`: a separately delegated Cloudflare child zone, with the `flixnet-api` Worker as its custom-domain origin.
- The Worker continues to use the existing `flixnet-social` D1 database.
- Blogger remains each member's own publishing and media origin.

This isolates the API's Cloudflare requirement to the API hostname and avoids migrating email, verification TXT records, and unrelated services.

## Required GitHub Actions secrets

Add these repository Actions secrets in the authoritative `Trendyzima/blogger-and-GitHub-` repository:

- `SPACESHIP_API_KEY`
- `SPACESHIP_API_SECRET`

The Spaceship API key needs `dnsrecords:read` and `dnsrecords:write`. Do not paste either credential into chat, commits, workflow inputs, or logs.

The existing `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets are reused. The Cloudflare token needs access to read/create the API child zone in the account and to manage the existing Worker/D1 deployment as already required by the Worker deployment workflow.

## Ordered recovery

1. Run **Provision Testagram API DNS child zone** with `create_if_missing=true`. It creates or inspects only the Cloudflare zone `api.flixnet.testagram.site`. It does not change Spaceship nameservers or records. Copy the two assigned Cloudflare nameservers from the Actions summary.
2. Run **Reconcile Testagram DNS at Spaceship** first with `apply_changes=false`. Inspect the summary. It reads the full Spaceship DNS inventory and plans only these changes:
   - apex GitHub Pages A and AAAA records;
   - `www` CNAME to `trendyzima.github.io`;
   - NS delegation for `api.flixnet.testagram.site` to the exact Cloudflare child-zone nameservers.
3. After reviewing the audit summary, run the same workflow with `apply_changes=true`. It removes only conflicting A/AAAA/ALIAS records at the apex, conflicting A/AAAA/CNAME/ALIAS records at `www`, and conflicting A/AAAA/CNAME/NS records at `api.flixnet` before writing the exact Cloudflare delegation. It leaves MX, TXT, CAA, SRV, and unrelated host records untouched. It writes the Pages records and API child-zone NS records, then reads them back and checks public DNS propagation.
4. Wait until `api.flixnet.testagram.site` is active in Cloudflare and public DNS returns the delegated Cloudflare nameservers.
5. Run the Worker deployment workflow in audit-only mode. Confirm the exact child-zone route inventory. Then run a code-only production deployment with D1 migrations and secret synchronization left disabled unless a separately reviewed change requires them.
6. The Worker deployment workflow checks health, OAuth PKCE, public feed, publishing capabilities, privacy boundaries, federation discovery, and Blogger media paths after deployment.
7. The Pages deployment workflow independently verifies GitHub Pages' approved HTTPS certificate, enforced HTTPS, and trusted HTTPS requests to both `testagram.site` and `www.testagram.site`. Its performance audit records cold, priming, and warm mobile Lighthouse runs after HTTPS passes.

## Safety invariants

- Never change the parent `testagram.site` nameservers as part of this recovery.
- Never replace or delete MX, TXT, CAA, SRV, DKIM, SPF, DMARC, or unrelated records.
- Never create a second D1 database or change the existing `flixnet-social` database binding.
- Never bypass the Worker workflow's authoritative child-zone check.
- Never declare DNS, HTTPS, Worker health, or mobile performance accepted from a workflow being queued or in progress. Require completed successful runs and public read-back evidence.

## Expected acceptance

- Public DNS resolves the apex to all four GitHub Pages IPv4 addresses and the four documented IPv6 addresses.
- `www.testagram.site` resolves through the Pages CNAME.
- `api.flixnet.testagram.site` is delegated to the exact Cloudflare nameservers assigned to its child zone.
- Both website hostnames pass trusted HTTPS checks.
- API `/health`, OAuth start/callback contract, public feed and capability checks pass.
- Cold and warm mobile performance artifacts are uploaded from the production deployment run.
