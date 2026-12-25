# Testagram Cloudflare Worker production operations

This document describes the **intended Blueski replacement configuration** in `wrangler.toml` and `.github/workflows/deploy-worker.yml`. Do not follow older `workers.dev`, GitHub Pages subpath, or secret-name instructions from previous setup notes.

## Production topology

- Target replacement Worker script: `blueski-api`
- Entry point: `worker/index.ts`
- Worker custom domain: `api.blueski.top`
- Frontend origins: `https://blueski.top` and `https://www.blueski.top` (the latter canonically redirects to the apex)
- D1 binding: `DB`
- Existing D1 database name: `flixnet-social`
- Worker Cron: exactly one `*/5 * * * *` trigger
- Google Blogger OAuth callback: `https://api.blueski.top/auth/google/callback`

The committed `wrangler.toml` intentionally contains `REPLACE-WITH-D1-DATABASE-ID`. The deployment workflow resolves the **existing** `flixnet-social` database from the Cloudflare account that owns the active `blueski.top` zone and substitutes its real UUID in the checked-out deployment workspace. It refuses to create a replacement database if the existing database cannot be found. Do not commit a live database UUID or create a second production database to work around a failed lookup.

## GitHub Actions repository secrets

Configure these in the authoritative repository's Actions secrets. The intended Cloudflare account is the new account connected to `momanyitrendy@gmail.com`; `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must both belong to that same account, and the token must be able to see the `blueski.top` zone and existing `flixnet-social` database:

| Secret | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API access for zone inspection, DNS record management, Worker deployment, secret inventory and D1 checks |
| `CLOUDFLARE_ACCOUNT_ID` | Must match the Cloudflare account that owns the active `blueski.top` zone |
| `BLOGGER_CLIENT_ID` | Google OAuth Web application client ID |
| `BLOGGER_CLIENT_SECRET` | Matching Google OAuth client secret |
| `BLOGGER_BLOG_ID` | Canonical **platform** Blogger blog ID used for platform-owned editorial operations; it is not a member's publishing destination |
| `GEMINI_API_KEY` | Optional AI features that are enabled in the Worker |
| `TESTAGRAM_VAPID_PUBLIC_KEY` | Web Push public key |
| `TESTAGRAM_VAPID_PRIVATE_KEY` | Matching Web Push private key |

The Cloudflare API token must be created under the new Cloudflare account connected to `momanyitrendy@gmail.com` and scoped to the single production `blueski.top` zone and required account resources only. Grant Zone Read and DNS Edit for `blueski.top`, plus Worker Scripts Edit and D1 Edit for the existing API release. Both Pages DNS reconciliation and the Worker deployment must resolve this same zone through `CLOUDFLARE_ACCOUNT_ID`; verify account ownership before dispatch. Do not grant account-wide DNS access when zone-scoped access is available. Cloudflare is the sole DNS control plane: all DNS records are managed in the Cloudflare zone; no registrar DNS API, registrar-specific token, or registrar DNS workflow is used. The domain registrar only holds the registration and the one-time authoritative nameserver delegation unless the domain is separately transferred to Cloudflare Registrar. It validates the Blogger OAuth client pair with Google's token endpoint without printing the secret or the client ID.

## Cloudflare Worker secrets

The Worker uses these secret names:

- `APP_CRYPTO_SECRET` — required, stable encryption/signing root. Preserve the existing value. Do not derive it from the Google OAuth client secret and do not rotate it as part of routine code deployment.
- `BLOGGER_CLIENT_ID` and `BLOGGER_CLIENT_SECRET` — Google OAuth Web client pair.
- `GEMINI_API_KEY`
- `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`

Optional secrets include `TESTAGRAM_MODERATOR_EMAILS` and the paired `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`. If one YouTube client secret exists, the other must exist too.

The deployment workflow checks secret **names only** with `wrangler secret list`; it never reads or prints secret values. With `sync_worker_secrets=false`, it preserves the existing Worker secret values and refuses a code-only deployment if required secret names are missing. Set `sync_worker_secrets=true` only when deliberately synchronizing the reviewed Blogger/Gemini/VAPID values from GitHub Actions secrets. The workflow separately requires the existing `APP_CRYPTO_SECRET` and will not replace it during that synchronization.

## Non-secret Worker variables

The current `wrangler.toml` is the source of truth:

- `APP_ORIGIN=https://blueski.top`
- `APP_BASE_PATH=/`
- `FEDERATION_ORIGIN=https://api.blueski.top`
- `PUBLIC_HANDLE_ORIGIN=https://blueski.top` (canonical Fediverse handle domain; Wrangler routes only `/.well-known/webfinger*` and `/.well-known/nodeinfo*` on the apex to this Worker)
- `GOOGLE_REDIRECT_URI=https://api.blueski.top/auth/google/callback`
- `YOUTUBE_REDIRECT_URI=https://api.blueski.top/auth/youtube/callback`
- `SESSION_TTL_SECONDS=604800`
- `GEMINI_MODEL=gemini-flash-latest`

The deployment workflow supplies the normalized platform `BLOGGER_BLOG_ID` at deploy time. Creator blog IDs are discovered per authenticated Google account and stored as member-owned connected blogs; never set one global member blog ID.

## New Cloudflare account alignment\n\nThe new account identity is the deployment target. The workflow resolves the account from the token-visible `blueski.top` zone and compares that account ID with the GitHub Actions `CLOUDFLARE_ACCOUNT_ID` secret. It also resolves the existing `flixnet-social` D1 database in that account and refuses to create a replacement. A matching email address alone is not API authentication: the token and account ID must be provisioned from the new account. Do not copy credentials from the previous Cloudflare account.\n\n## Safe deployment procedure

The Worker release workflow is intentionally **manual**. A frontend merge or GitHub Pages deployment does not deploy the Worker or mutate production D1.

Open Actions → **Deploy Testagram API** → Run workflow on `main`.

1. **Read-only preflight:** set `audit_only=true`, leave `apply_d1_migrations=false` and `sync_worker_secrets=false`. This validates the Cloudflare credentials, Google OAuth client, existing D1 database, required Worker secret names and live Worker route inventory. It stops before D1 mutation or Worker deployment.
2. **Code-only release:** after a successful preflight, set `audit_only=false`, `apply_d1_migrations=false`, `sync_worker_secrets=false`. This preserves existing Worker secrets and D1 data.
3. **Schema release:** set `apply_d1_migrations=true` only when the migration set in the workflow has been reviewed and the existing production data/ownership audit is expected to pass.
4. **Credential synchronization:** set `sync_worker_secrets=true` only when the matching GitHub Actions Blogger/Gemini/VAPID secrets are intentionally being synchronized. Never use this option to rotate `APP_CRYPTO_SECRET`.

The workflow performs pre-deployment release tests, D1 schema/ownership checks, secret-name checks, deploys the Worker, then verifies the live D1 binding, Cron, OAuth client ID fingerprint, redirect URI, PKCE cookie, Google authorization endpoint, callback rejection of an intentionally invalid code, public/protected API boundaries and production capability contract. Audit-only mode is read-only.

## Creator-owned Blogger identity and publishing

Every creator owns and publishes through their **own** Blogger blog.

- Testagram sign-in verifies Google's signed ID token, audience, issuer, expiry, immutable `sub`, and verified email.
- Blogger OAuth is bound to the same Google `sub` and normalized verified email. A mismatch invalidates the Blogger connection and revokes connected-blog roles.
- Blog discovery uses Blogger `users/self/blogs` and retains only blogs where the account has `ADMIN` or `AUTHOR` rights. The platform editorial blog is excluded from member destinations.
- Publishing, upload jobs, media assets, post-owner mirrors and storage destinations are owner/blog scoped. D1 tenant-isolation migrations reject cross-member blog, asset and post ownership.
- Unified feeds retain the original Blogger post and creator ownership. Never copy creator content into a single central Testagram Blogger account.

## Current Blogger media contract — important limitation

Blogger remains the canonical media store. The Blogger API v3 `posts.insert` endpoint does not provide a general binary-media upload operation.

The current production capability endpoint reports:

- `nativeTextPublishing: true`
- `nativeMediaPublishing: false`

Do not advertise native media publishing as a completed one-click Testagram upload until this capability is deliberately implemented and changed after acceptance testing.

Current media workflows:

- **Images:** the in-app image route supports JPEG, PNG and GIF up to 3 MB through the member's configured Blogger Mail2Blogger address. It requires Gmail send authorization, Blogger's “save emails as draft posts” setting, the matching verified Google account, and a connected member-owned blog. The Worker verifies the bytes and later reconciles the marked Blogger draft before registering the Blogger-hosted asset.
- **Videos:** Testagram creates an owner-scoped, idempotent Blogger draft with a unique marker. The creator must open that draft in Blogger's native editor, use Blogger's Insert video control, save the draft, and return to Testagram for synchronization and verification. The app must not claim it directly streamed video bytes to Blogger.
- **Playback:** native Blogger `video.g` iframe references are discovered from Blogger post HTML. A successful iframe HTML response proves only that the player document is reachable; it does not prove actual playback, seeking, fullscreen, sound, or recovery. Those require browser-level playback acceptance against a real creator-owned post.

Original media bytes remain in Blogger. D1 stores ownership and metadata, not a second copy of the creator's media. Do not silently substitute YouTube or a central Testagram media store for Blogger video ownership.

## Live verification and monitoring

The Worker health endpoint is `https://api.blueski.top/health`. It validates the runtime crypto primitives and returns the Worker service identity. The unauthenticated `/api/me` and public discovery endpoints also exercise D1-backed reads.

The production availability workflow monitors:

- `https://blueski.top`
- `https://www.blueski.top` and its canonical redirect
- `https://api.blueski.top/health`
- the public Blogger feed endpoint

The scheduled checks validate HTTPS/TLS through strict `curl` certificate verification, HTTP responses and the expected service/feed contracts. These are availability checks, not a substitute for authenticated creator publishing tests or browser-level video playback tests.

## Google consent and public launch

The OAuth Web application must register `https://api.blueski.top/auth/google/callback` as an authorized redirect URI. The canonical Fediverse handle namespace is `@handle@blueski.top`. The Worker owns only the apex WebFinger and NodeInfo discovery paths; all ordinary website paths remain served by the Pages application. The release workflow first inventories the Cloudflare route table and refuses to replace either discovery route if another Worker owns it, then verifies both routes after deployment. If the optional read-only YouTube integration uses this client, also register `https://api.blueski.top/auth/youtube/callback`. Add `blueski.top` as an authorized domain and `https://blueski.top` as an authorized JavaScript origin. The Blogger connection requests OpenID, email, profile and Blogger API access. Gmail Mail2Blogger authorization is a separate user grant for `gmail.send`. Review Google's current consent-screen verification and publishing requirements before opening access to a wider public population. Blogger quotas and per-blog permissions continue to apply.


## Optional bounded VPS video-feed ingestion

The VPS lane is disabled unless all four Cloudflare Worker secrets are present:

- `VIDEO_INGEST_URL=https://ingest.blueski.top`
- `VIDEO_INGEST_HMAC_KEY` — a 64-character random hexadecimal string.
- `VIDEO_INGEST_ACCESS_CLIENT_ID`
- `VIDEO_INGEST_ACCESS_CLIENT_SECRET`

Generate one HMAC value once using a cryptographically secure generator (for example, `openssl rand -hex 32`). Store the exact same 64 ASCII characters in the Cloudflare Worker secret and in a host-side key file mounted read-only into the VPS container. The host key file must be mode 0400 and readable by container UID/GID 10001. Never put it in GitHub Actions, source code, Compose YAML, logs or a client app.

Create a Cloudflare Tunnel public hostname for `ingest.blueski.top` pointing to `http://127.0.0.1:8788`, and protect that hostname with a Cloudflare Access service-auth policy that permits only the Main Worker's service token. Do not create a public A/AAAA record to the VPS and do not expose port 8788 on a public interface. The container's host binding is loopback-only. HMAC remains mandatory behind Access.

Main schedules at most one job per five-minute cron tick (6/hour maximum), persists job identity/lease/ETag/Last-Modified in D1, and enforces a 30-minute per-blog cooldown. It accepts only candidate post IDs already present in the member-owned Blogger ownership ledger and writes a bounded metadata-only D1 candidate queue (maximum 500 pending rows, four-hour TTL). Only after that durable queue write does Main send the authenticated delete acknowledgment to the VPS. A separate scheduled verification batch re-fetches the exact post using the member's own OAuth grant and checks the connected blog, public privacy state, canonical URL, LIVE status and Blogger-native video classification before promoting it to `blogger_public_posts`. Failed acknowledgments reuse the same job ID; the VPS manifest expires within four hours regardless.

This optional lane stores only short-lived metadata manifests. It does not store video bytes or replace the existing Cloudflare/Blogger sync. If the VPS is stopped, full, sleeping or unreachable, Main's ordinary Blogger synchronization, public feeds, playback and federation continue without waiting for it. A missing or partial secret set is rejected by deployment preflight.
