# Dynamic Webapp Contract — Blueski Production

**Website owner:** `Trendyzima/blogger-and-GitHub-`  
**Production origins:** `https://blueski.top`, `https://www.blueski.top`  
**API origin:** `https://api.blueski.top`  
**Hosting:** GitHub Pages, built and deployed by this repository's GitHub Actions workflow.

## Non-negotiable hosting boundary

The apex and `www` website remain on GitHub Pages from this repository. Keep the root `CNAME` set to `blueski.top`; the Pages artifact must include it. Cloudflare remains authoritative for DNS and hosts the API Worker at `api.blueski.top`. Do not move the website to Cloudflare Pages, Vercel, the Flutter repository, or the VPS. Do not restore `testagram.site` as a website origin.

GitHub Pages serves the compiled frontend assets. The React application hydrates in the browser and obtains changing product state from the Main API and member-owned Blogger feeds. Dynamic behavior does not require moving static asset hosting to a server-rendered host.

## Data ownership and runtime

- Main React/Vite application: navigation, route rendering, client state, responsive UI and API orchestration.
- Main Cloudflare Worker + D1: authenticated social/account state, authorization, feed assembly, search, messaging, notifications, communities, Q&A, marketplace and federation product state.
- Blogger: each member's own canonical publishing and durable media origin. Never aggregate from a central Testagram Blogger account.
- Temporary VPS worker: metadata-only Blogger video discovery/staging with bounded TTL; never a frontend host, general API, durable media host or federation service.
- Federation: protocol delivery and remote content integration through the approved Main/Cloudflare interfaces.

## Dynamic page contract

Every route that presents changing member, creator, community or social data must:
1. Load from a documented Main API endpoint or the member-owned Blogger feed; never present hard-coded demo records as live product data.
2. Show explicit loading, empty, error and retry states. An API failure must not be disguised as an empty successful result.
3. Apply authenticated mutations through Main with server-side authorization; client-side visibility is not authorization.
4. Refresh or reconcile after successful mutations and when returning to a visible tab where freshness matters.
5. Use bounded pagination/cursors for unbounded feeds and lists.
6. Preserve account identity, existing Blogger blog IDs/post IDs, sessions, privacy and ownership.
7. Keep public data public and private data behind the authenticated API; do not put OAuth tokens or secrets in the browser bundle.

| Web route / surface | Dynamic source of truth |
|---|---|
| Home, posts, videos, mentions, saved, video history | Main feed APIs and verified member-owned Blogger public-post/video index |
| Search, explore, trending, hashtags, people | Main search/discovery/trending APIs plus public feed-derived signals |
| Profile and member directory | Main account/profile/follow APIs; public Blogger author references remain source-linked |
| Notifications and messages | Main notification, conversation and message APIs; realtime stream where supported |
| Communities and community Pages | Main community/Page APIs, membership roles, posts, discussions and follower data |
| Questions and answers | Main knowledge/Q&A APIs, including question, answer, vote and follow state |
| Marketplace and monetization | Main commerce, seller, order and creator-ledger APIs; authoritative balances stay server-side |
| Federation | Main federation APIs and approved ActivityPub federation integration |
| Settings, moderation, curation and custom feeds | Main account preferences, moderation, list and feed APIs |
| About | Live product/session data and route navigation through the React application |\n| Privacy, terms and Blogger media policy | Versioned D1 legal documents served by the public Main API and rendered by the dynamic policy viewer; HTML shells contain no policy body copy |

This table is an implementation contract, not a claim that every endpoint or production workflow has already passed acceptance.

## Verified implementation observations at audit time

- The React entry point is `src/main.tsx`; its production API origin is pinned to `https://api.blueski.top`.
- `src/blogger.ts` fetches public posts and the unified public video feed from Main API endpoints and explicitly refuses to substitute one central Blogger account.
- The webapp already has live API-backed profile, follow, federation interaction, community, Page, Q&A and conversation flows. Continue these implementations; do not replace working features with static mock pages.
- Message inbox/thread metadata remains API-backed, but legacy plaintext previews and bodies must stay hidden. The Main Worker now returns metadata only for the legacy web messaging route and does not decrypt message bodies for browser delivery. Secure composition remains fail-closed until the web client has verified device-key registration, recipient-key verification, recovery and end-to-end decryption. Keep this consistent with Flutter.
- Existing lazy-loaded route modules and `APP_ROUTES` remain the web navigation model. Route-by-route production acceptance still needs to prove that each screen's data source, loading/error/empty state and mutations work against the deployed API.
- The production root `CNAME` currently contains `blueski.top`; `.github/workflows/deploy.yml` builds the Vite app and includes CNAME in the Pages artifact.

## Release and acceptance gates

- `npm ci`, `npm run typecheck`, `npm run build`, and the relevant route/feed/auth/publishing/federation regression suites pass on the exact release commit.
- Verify the Pages artifact contains `CNAME` with `blueski.top`; verify GitHub Pages custom-domain and HTTPS state.
- Verify `https://blueski.top` and `https://www.blueski.top` load the same current application and all JS/CSS/chunks/service-worker assets.
- Verify API calls target `https://api.blueski.top`; test session-bound requests, CORS, pagination, retry/error behavior and mutations.
- Test each route with signed-out, signed-in and role-restricted accounts as applicable. Use real API responses, not screenshots or source inspection alone.
- Verify Blogger discovery and publishing preserve the signed-in member's own blog ownership and existing posts.
- Verify video discovery and playback resolve to the original Blogger-hosted media/player, not a VPS-hosted permanent copy.
- A passing build or workflow is not, by itself, proof of production acceptance.

## Change safety

Do not rewrite authentication, OAuth callbacks, D1 ownership, Blogger grants, DNS or production secrets as part of UI hydration work. Make route changes incrementally, preserve deep links and browser history, and never remove a working route merely because its backend request is temporarily unavailable.


## Dynamic public policy routes

- `/privacy/`, `/terms/` and `/blogger-media-policy/` are dynamic document viewers, not standalone policy-content pages.
- The canonical policy records are versioned rows in D1 `legal_documents`; the public read-only endpoint is `GET /api/legal-documents/{privacy|terms|blogger-media-policy}`.
- The browser viewer validates the requested slug, fetches from `https://api.blueski.top`, renders only allow-listed HTML elements and attributes, and exposes a retry state when the API is unavailable.
- Policy body text must not be copied back into the public HTML shells. Policy changes must be reviewed and delivered through a versioned D1 migration.
- Before the dynamic viewer is enabled on production Pages, the Worker migration and API code must be deployed together. Do not publish the new shells while the production API lacks the legal-document endpoint.
