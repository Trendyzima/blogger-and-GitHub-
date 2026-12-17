# Testagram Production Domain — Source of Truth

**Status:** Authoritative project decision  
**Production website:** `blueski.top` and `www.blueski.top`  
**Authoritative repository:** `Trendyzima/blogger-and-GitHub-`  
**Repository URL:** https://github.com/Trendyzima/blogger-and-GitHub-  
**Default branch:** `main`

## 1. Authoritative website decision

The production Testagram website is served at `https://blueski.top`, with `https://www.blueski.top` as its alias. Both hostnames must be built and deployed from:

`https://github.com/Trendyzima/blogger-and-GitHub-`

The old website hostnames `testagram.site` and `www.testagram.site` are retired from frontend delivery. They must not be restored in the Pages CNAME, frontend canonical metadata, website monitoring, CORS allowlist, or website DNS reconciliation.

The production backend is being moved to the existing Cloudflare Worker at `https://api.blueski.top`, in the active `blueski.top` Cloudflare zone. Its Google sign-in callback is `https://api.blueski.top/auth/google/callback`; the optional read-only YouTube callback is `https://api.blueski.top/auth/youtube/callback`. The public ActivityPub/WebFinger handle namespace remains `@handle@testagram.site` for now because its apex discovery route is still owned by the legacy `testagram-web` Worker. Do not change that public identity until its separate route-ownership handoff is reviewed and verified. The existing VAPID contact mailbox also remains unchanged; it is not a service hostname.

Do not treat `Trendyzima/testagram-flutter-client-` as the production source repository or hosting target. Do not redirect the website to a Flutter deployment.

## 2. Required deployment relationship

`Trendyzima/blogger-and-GitHub-` → its GitHub Actions build and GitHub Pages deployment → `blueski.top` and `www.blueski.top` → valid HTTPS.

The authoritative repository's root `CNAME` and Pages artifact must identify `blueski.top`. The production deployment workflow must verify that the GitHub Pages API reports `blueski.top`, that its certificate is approved, and that HTTPS enforcement is enabled. It must then test both website hostnames with strict TLS verification.

## 3. DNS and provider ownership

Cloudflare is the sole DNS management control plane. The `blueski.top` zone is the website and API zone. Its observed public nameservers are `ernest.ns.cloudflare.com` and `melody.ns.cloudflare.com`; the Cloudflare zone API must confirm those exact assignments and active full-zone status before DNS writes.

GitHub Pages routing records for `blueski.top` are the four GitHub Pages A records, the four GitHub Pages AAAA records, and `www` CNAME to `trendyzima.github.io`. All must be DNS-only. The reconciliation workflow is audit-only by default. On explicit approval it may replace only stale A/AAAA/CNAME records at the exact Blueski apex and www hostnames; all email, verification, API, and other unrelated records are preserved.

The `blueski.top` zone contains the GitHub Pages website records and will contain the `api.blueski.top` Worker custom domain. The website DNS reconciliation workflow is deliberately limited to the apex and `www` records; it preserves the API subdomain. The `testagram.site` zone still owns the legacy public WebFinger route and any existing email/verification records; do not delete or redirect those records as part of the API cutover.

## 4. Preserve the existing product architecture

A website-domain migration is not permission to replace or disconnect the application. Preserve:
- Blogger as each member's own canonical publishing and media origin.
- The existing Cloudflare Worker API and Cloudflare D1 social/account data.
- Google authentication, OAuth callbacks, and session handling.
- Social feeds, profiles, follows, likes, replies, reposts, bookmarks, search, messaging, Pages, communities, and Q&A.
- Marketplace/commerce, seller and order workflows, and M-Pesa integration.
- Notifications, creator/publishing studio, and vertical video.
- Existing Worker custom domain `api.blueski.top` and D1 database `flixnet-social`.

Do not change API hostnames, OAuth callback URLs, media ownership, backend routes, or database bindings merely to replace the website domain.

## 5. Required post-deployment verification

| Check | Expected result |
|---|---|
| Repository source | `Trendyzima/blogger-and-GitHub-` |
| Pages custom domain | `blueski.top` |
| Apex website | `https://blueski.top` serves Testagram |
| WWW website | `https://www.blueski.top` serves or canonically redirects to the apex |
| HTTP behavior | Both HTTP website hostnames redirect to HTTPS |
| TLS | Valid certificate covers both website hostnames |
| Frontend assets | HTML, JS, CSS, icons, manifest and service worker load successfully |
| Frontend CORS | `https://blueski.top` and `https://www.blueski.top` are accepted; retired website origins are rejected |
| Backend health | `https://api.blueski.top/health` returns the Worker health contract |
| OAuth | Google callback is `https://api.blueski.top/auth/google/callback`; the public WebFinger handle remains `@handle@testagram.site` until its separately approved route handoff |
| Mobile performance | Cold and warm Lighthouse measurements captured after release |

Also verify DNS answers from independent public resolvers, GitHub Pages API custom-domain state, certificate approval, canonical redirect behavior, and the actual deployed build. A successful workflow run alone is not proof of production acceptance.

## 6. Google OAuth client configuration

Because the frontend origin is changing, add `https://blueski.top` and, if Google sign-in is initiated from the alias before redirect, `https://www.blueski.top` to the OAuth Web application's Authorized JavaScript origins. Register `https://api.blueski.top/auth/google/callback` as an authorized redirect URI. If the optional read-only YouTube integration uses this client, also register `https://api.blueski.top/auth/youtube/callback`. The consent-screen authorized domain must include `blueski.top`; never use a frontend URL as the OAuth callback.

## 7. Change-control

Before future production changes, inspect the current repository and provider state again. This document establishes the website-domain decision and preserves the separate backend API hostname; it does not replace live verification of DNS, GitHub Pages settings, Cloudflare zone ownership, Worker deployment, OAuth registration, or TLS state.
