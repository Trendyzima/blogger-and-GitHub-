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

The production backend and federation API are served by the Cloudflare Worker at `https://api.blueski.top`, in the active `blueski.top` Cloudflare zone. The canonical public ActivityPub/WebFinger handle namespace is `@handle@blueski.top`; WebFinger and NodeInfo discovery on `blueski.top` are routed to the same authoritative Worker as the API. The API-host alias remains available for protocol endpoint access, but it is not a second public handle namespace. Google sign-in uses `https://api.blueski.top/auth/google/callback`; the optional read-only YouTube callback is `https://api.blueski.top/auth/youtube/callback`. The VAPID contact mailbox is `admin@blueski.top`.

Do not treat `Trendyzima/testagram-flutter-client-` as the production source repository or hosting target. Do not redirect the website to a Flutter deployment.

## 2. Required deployment relationship

`Trendyzima/blogger-and-GitHub-` → its GitHub Actions build and GitHub Pages deployment → `blueski.top` and `www.blueski.top` → valid HTTPS.

The authoritative repository's root `CNAME` and Pages artifact must identify `blueski.top`. The production deployment workflow must verify that the GitHub Pages API reports `blueski.top`, that its certificate is approved, and that HTTPS enforcement is enabled. It must then test both website hostnames with strict TLS verification.

## 3. DNS and provider ownership

The intended Cloudflare account is the new account connected to `momanyitrendy@gmail.com`. Cloudflare is the sole DNS management control plane. The `blueski.top` zone is the website and API zone. The Cloudflare zone API is the source of truth for the nameservers assigned to the active `blueski.top` zone. GitHub Actions must validate that the new Cloudflare account returns exactly two valid Cloudflare nameservers and that independent public resolvers (1.1.1.1 and 8.8.8.8) report that exact assigned pair before production release. Do not pin a previous account's nameserver pair in code.

GitHub Pages routing records for `blueski.top` are the four GitHub Pages A records, the four GitHub Pages AAAA records, and `www` CNAME to `trendyzima.github.io`. All must be DNS-only. The reconciliation workflow is audit-only by default. On explicit approval it may replace only stale A/AAAA/CNAME records at the exact Blueski apex and www hostnames; all email, verification, API, and other unrelated records are preserved.

The `blueski.top` zone contains the GitHub Pages website records and will contain the `api.blueski.top` Worker custom domain. The website DNS reconciliation workflow is deliberately limited to the apex and `www` records; it preserves the API subdomain. The retired `testagram.site` domain is not a canonical website or federation identity. Preserve unrelated legacy email/verification records only where still required; never advertise it as a Blueski actor or handle origin.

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
| OAuth | Google callback is `https://api.blueski.top/auth/google/callback`; the canonical public WebFinger handle is `@handle@blueski.top` |
| Mobile performance | Cold and warm Lighthouse measurements captured after release |

Also verify DNS answers from independent public resolvers, GitHub Pages API custom-domain state, certificate approval, canonical redirect behavior, and the actual deployed build. A successful workflow run alone is not proof of production acceptance.

## 6. Google OAuth client configuration

Because the frontend origin is changing, add `https://blueski.top` and, if Google sign-in is initiated from the alias before redirect, `https://www.blueski.top` to the OAuth Web application's Authorized JavaScript origins. Register `https://api.blueski.top/auth/google/callback` as an authorized redirect URI. If the optional read-only YouTube integration uses this client, also register `https://api.blueski.top/auth/youtube/callback`. The consent-screen authorized domain must include `blueski.top`; never use a frontend URL as the OAuth callback.

## 7. Change-control

Before future production changes, inspect the current repository and provider state again. This document establishes the website-domain decision and preserves the separate backend API hostname; it does not replace live verification of DNS, GitHub Pages settings, Cloudflare zone ownership, Worker deployment, OAuth registration, or TLS state.
