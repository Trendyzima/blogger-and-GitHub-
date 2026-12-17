# Testagram Production Domain — Source of Truth

**Status:** Authoritative project decision  
**Production domains:** `testagram.site` and `www.testagram.site`  
**Authoritative repository:** `Trendyzima/blogger-and-GitHub-`  
**Repository URL:** https://github.com/Trendyzima/blogger-and-GitHub-  
**Default branch currently documented by repository links:** `main`

## 1. Non-negotiable source-of-truth decision

The production website at `https://testagram.site` (and its `www` hostname) must be built and deployed from:

`https://github.com/Trendyzima/blogger-and-GitHub-`

This is the authoritative Testagram repository for this domain and this work. All future investigation, fixes, deployment workflow changes, domain configuration changes, and production verification for these hostnames must start from this repository.

Do not substitute another repository because its name sounds like a frontend, Flutter client, or Testagram project. In particular:

- **Do not** treat `Trendyzima/testagram-flutter-client-` as the production source repository for `testagram.site`.
- **Do not** point either production hostname at a deployment produced by that repository.
- **Do not** make changes in that repository as though they fix the authoritative production website.
- Do not transfer, split, or replace the existing backend or product features as part of a domain repair unless a separately approved architecture change requires it.

An auxiliary repository may exist for a separate client or purpose. Its existence does not change the source-of-truth decision above.

## 2. Required deployment relationship

The intended chain is:

`Trendyzima/blogger-and-GitHub-` → its verified build/deployment workflow → its verified hosting project/origin → `testagram.site` and `www.testagram.site` → valid HTTPS.

The actual workflow and hosting target must be discovered from repository configuration and provider settings. Do not assume that a provider, Pages project name, branch, build command, output directory, CNAME target, Cloudflare record value, proxy mode, or SSL mode is correct merely because it is common or appeared in an earlier conversation.

GitHub Pages is described in the repository README as a delivery surface for the interface. The README alone does not prove the current custom-domain binding, DNS values, or live deployment state. Confirm those from the actual workflow, repository settings, hosting dashboard/API, DNS zone, and live responses before making changes.

## 3. Mandatory inspection before any production change

Work in this order:

1. Confirm the repository identity is exactly `Trendyzima/blogger-and-GitHub-`.
2. Inspect the default branch, root files, build scripts, and the complete `.github/workflows/` directory.
3. Identify the workflow that builds and deploys the production frontend. Record its trigger, checkout repository/ref, runtime, install/build commands, artifact/output directory, deployment action, target project/site, and required secrets or variables (names only; never reveal secret values).
4. Inspect the repository's custom-domain files/settings, including any `CNAME` file and the hosting provider's custom-domain association.
5. Inspect the actual DNS zone for both `testagram.site` and `www.testagram.site`. Record current record type, name, target/value, proxy status, and TTL. Do not infer a record from a template or another repository.
6. Confirm the provider-side domain verification and TLS/SSL configuration for both hostnames.
7. Compare the observed configuration with the intended deployment chain. Identify the precise mismatch before changing anything.
8. Make the smallest safe correction in the authoritative repository or the correct provider control plane. Preserve unrelated DNS records and backend routes.
9. Wait for the deployment and DNS/TLS changes to propagate. Then verify the production site from the public internet.

If any provider dashboard, DNS zone, or secret-dependent state is inaccessible, document that exact limitation and stop before making speculative changes. Never claim DNS, hosting, or SSL is fixed without live evidence.

## 4. DNS and HTTPS safety rules

- Never change DNS based on the mistaken assumption that `testagram-flutter-client-` is the source.
- Never invent A, AAAA, CNAME, TXT, or other record values.
- Never delete mail, verification, API, Worker, or other unrelated records while repairing website routing.
- Do not change nameservers, proxy mode, SSL mode, or origin settings without confirming the current provider architecture and impact.
- Ensure both apex (`testagram.site`) and `www.testagram.site` are intentionally configured. Decide which is canonical and verify the other redirects to it consistently; do not create a redirect loop.
- HTTPS must work for both hostnames with a valid certificate and correct hostname coverage. HTTP should redirect to HTTPS.
- A successful workflow run alone is not proof that DNS points to the right deployment or that the public site serves the expected build.
- Do not disable TLS verification or recommend bypassing browser certificate warnings as a fix.

## 5. Preserve the existing Testagram product architecture

A domain/deployment repair is not permission to replace or disconnect the application. Keep the existing integrations and product capabilities in the authoritative repository working, including:

- Blogger as the canonical public content and media platform.
- The existing Cloudflare Worker APIs and Cloudflare D1 social/account data.
- Authentication and Google OAuth/session handling.
- Social feed, profiles, follows, likes, replies, reposts, bookmarks, search, messaging, Pages, communities, and Q&A.
- Marketplace/commerce, seller and order workflows, and the M-Pesa payment integration (which remains fail-closed until its required production configuration and provider verification are complete).
- The shared notification pipeline, notification preferences, and unread state.
- Creator/publishing studio and vertical video experience.

Do not silently replace the backend, change canonical content ownership, or move media storage while addressing domain routing. Any separate product/architecture change needs its own explicit scope.

## 6. Required post-deployment verification

Verify and record evidence for each item:

| Check | Expected result |
|---|---|
| Repository source | Deployment is built from `Trendyzima/blogger-and-GitHub-` |
| Workflow | Correct production workflow completes successfully |
| Build artifact | Expected production frontend artifact is deployed |
| Apex domain | `https://testagram.site` returns the intended Testagram site |
| WWW domain | `https://www.testagram.site` returns the intended site or redirects to the chosen canonical hostname |
| HTTP behavior | Both HTTP hostnames redirect to HTTPS |
| TLS | Valid, unexpired certificate covers each served hostname; no browser certificate warning |
| Frontend assets | Main HTML and critical JS/CSS assets load successfully |
| Backend health | Existing production Worker health endpoint returns its documented healthy response |
| OAuth entry | Sign-in begins with the configured Google OAuth client and expected callback |
| Core product smoke test | Feed, profiles, search, notifications, and marketplace entry points load without deployment-induced failures |

Capture the workflow run URL/commit, DNS observations, HTTP status/redirect chain, certificate result, and backend health response. Never include secret values, OAuth tokens, payment credentials, or private user data in documentation or logs.

## 7. Change-control rule for future sessions and contributors

Before proposing or executing a Testagram production-domain change, read this document and inspect the current repository state again. Repository configuration can change; this document establishes repository authority and safe procedure, not permanent DNS values.

If a conversation, issue, workflow, or earlier assistant response names a different repository as the source for `testagram.site`, treat that as an error unless the project owner explicitly changes this decision. Do not act on the conflicting instruction silently. Ask for explicit confirmation before changing the authoritative repository.

## 8. Current known facts versus items still requiring live inspection

**Confirmed from the project decision and repository README:**

- `Trendyzima/blogger-and-GitHub-` is the authoritative repository for the production domain.
- The project describes Blogger as canonical for public posts/media, Cloudflare D1 for social/account records, Cloudflare Workers for APIs, and GitHub Actions/GitHub Pages in its delivery and publishing workflows.
- The existing social, commerce, creator, and notification systems are part of the product and must be preserved.

**Not established by this document and must not be guessed:**

- Current DNS record values and proxy settings.
- The exact hosting project/site identifier and provider-side custom-domain bindings.
- The exact production deployment workflow and its latest successful run.
- Whether both hostnames currently pass public DNS, redirect, and TLS checks.

These unknowns must be inspected against live configuration before a DNS or hosting change is made.


## 9. DNS control-plane decision — Cloudflare only

Cloudflare is the sole DNS management control plane for `testagram.site`. DNS records, record audits, record reconciliation, and DNS API credentials must live in Cloudflare and the authoritative repository's Cloudflare-only workflows. Do not introduce registrar DNS APIs, registrar-specific DNS credentials, registrar record-sync scripts, child-zone delegation, or a second DNS provider.

The domain registrar is not the DNS control plane. It is used only for domain registration and, during the cutover, the one-time delegation of the domain to the exact nameservers assigned by the active Cloudflare **full** zone. After delegation, all record-level DNS operations take place in Cloudflare. A transfer to Cloudflare Registrar is a separate registrar change and is not required for Cloudflare-only DNS management.

Production DNS acceptance requires:
- Public authoritative NS answers match the exact nameservers returned by the Cloudflare zone API.
- Cloudflare zone status is `active` and zone type is `full`.
- Apex A/AAAA and `www` records route to GitHub Pages and are DNS-only.
- Existing MX, SPF, DKIM, DMARC, Resend, R2, Worker, verification and other service records remain present and correct.
- Both website hostnames pass public DNS, trusted HTTPS and GitHub Pages custom-domain checks.
