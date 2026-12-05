# Flixnet Cloudflare API setup

This backend is scaffolded but is NOT live until the Cloudflare resources and secrets below are configured.

## 1. Create Cloudflare resources

Install Node.js 22, then from the repository root run:

```bash
npm install
npx wrangler login
npx wrangler d1 create flixnet-social
```

Copy the D1 database ID returned by Wrangler into `wrangler.toml` at `database_id`. Then initialize the schema:

```bash
npx wrangler d1 execute flixnet-social --remote --file=worker/schema.sql
```

## 2. Configure Google OAuth

Use a Google OAuth 2.0 **Web application** client. Add this exact authorized redirect URI after the Worker URL is known:

`https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/auth/google/callback`

The OAuth consent screen must include OpenID, email, profile and Blogger API access. The client must be configured for the intended user population and published/verified as Google requires.

Set the Worker variables/secrets:

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put SESSION_SIGNING_KEY
npx wrangler secret put TOKEN_ENCRYPTION_KEY
```

Generate 32-byte keys locally; do not commit them:

```bash
openssl rand -base64 32
```

Use a different random value for each secret. TOKEN_ENCRYPTION_KEY must be base64 for exactly 32 bytes. SESSION_SIGNING_KEY should be a separate high-entropy random value.

Set `GOOGLE_REDIRECT_URI` in wrangler.toml to the exact callback URL. Set APP_ORIGIN and APP_BASE_PATH to the deployed frontend origin and path. For the current GitHub Pages site they are configured as `https://trendyzima.github.io` and `/blogger-and-GitHub-/`.

## 3. Deploy and connect frontend

```bash
npx wrangler deploy
```

Copy the Worker URL and set `VITE_FLIXNET_API_URL` in the GitHub Pages build environment. Add it as a GitHub Actions repository variable named `VITE_FLIXNET_API_URL`, then update the Pages workflow build step to pass it as an environment variable. The frontend must be rebuilt after this variable is set.

For automated Worker deployment, add GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs Worker Scripts edit and D1 edit permissions for the target account.

## Current API scope

- Google OAuth Authorization Code + PKCE; server-side ID-token audience check.
- Blogger API authorization and discovery of blogs available to the signed-in Google user.
- Server-side encrypted Blogger refresh-token storage (AES-GCM).
- HttpOnly signed session cookie and D1-backed session expiry.
- Publish posts only to a blog discovered for the signed-in user.
- Blogger-first media registry: Blogger stores the original image; D1 stores metadata and ownership; the Worker can cache public Blogger-hosted images at the edge.
- Direct binary uploads to Cloudflare are disabled. Upload images through Blogger Media Manager (`https://www.blogger.com/mediamanager`) or the Blogger editor, then register the resulting `blogger.googleusercontent.com` / `bp.blogspot.com` URL in Flixnet.
- Follow and abuse-report write endpoints.
- D1 tables for reactions, notifications and moderation reports.

## Important limitations before public launch

- GitHub Pages and a Worker on a separate workers.dev domain can encounter browser third-party-cookie restrictions. For reliable production sessions, put the Worker behind a same-site custom API domain (for example api.your-domain) and configure APP_ORIGIN/CORS accordingly.
- The current worker has no public admin moderation dashboard, rate limiting, malware scanning, video transcoding, signed private-media delivery, account deletion flow, or abuse escalation process. Do not advertise those as complete.
- Email verification status is sourced from Google's verified email claim; this is not an independent Flixnet email-verification flow.
- Blogger's API quotas, per-blog permissions and content policies still apply.
- OAuth scopes must be reviewed and the Google OAuth consent screen verified for public worldwide use before production.


## Blogger-first media storage

Blogger is the authoritative file store. The Blogger API v3 `posts.insert` method accepts a Posts resource and content HTML; its documented request does not provide a native binary-media upload operation. Flixnet therefore does not copy uploaded bytes into R2. Members upload through Blogger Media Manager or the Blogger editor, then register the Blogger-hosted image URL. Cloudflare D1 stores only the asset metadata and ownership record. The Worker media route fetches the original Blogger URL and uses Cloudflare edge cache for delivery; it does not persist another media copy. Video uploads should use Blogger native video posting and are discovered from Blogger feed embeds.
