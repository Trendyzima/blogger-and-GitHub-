# Flixnet Social — Blogger-first

Blogger is the canonical content and media platform. This repository contains the social-reading interface, build pipeline, and explicitly dispatched publishing automation.

## Architecture
- **Blogger** stores canonical posts, HTML content, Blogger-hosted images/videos, labels, comments, archives, and public URLs.
- **Cloudflare D1** stores social relationships and media metadata (ownership, Blogger URL, MIME type, dimensions, captions, and post references); it does not store media bytes.
- **Cloudflare Workers** enforce account ownership and serve Blogger-hosted images through edge caching. R2 is not part of the media path.
- **Flixnet** reads Blogger's public JSON feed and presents a responsive social feed and discovery interface. Blogger author records are used to build read-only member profile cards automatically (display name, profile URL, and profile image when supplied); each profile links back to its Blogger identity and filters that author's posts within the currently loaded feed.
- **GitHub Actions** builds/deploys the frontend and can publish a post to Blogger after an authorized manual workflow dispatch.
- GitHub Pages is a delivery surface for the interface, not a second content database.

The configured public feed is `https://hotladiesprettynyash.blogspot.com`. Its public Blogger blog ID is `1886380885620318522`. Change `BLOG_URL` and `BLOG_ID` in `src/blogger.ts` if the canonical blog changes.

## Local development
```bash
npm install
npm run typecheck
npm run build
npm run dev
```

## Blogger publishing workflow
The workflow `.github/workflows/publish-to-blogger.yml` accepts a title, HTML body, labels, and draft/publish choice. Configure these GitHub Actions repository secrets:
- `BLOGGER_BLOG_ID` — set to `1886380885620318522` for the currently connected blog
- `BLOGGER_CLIENT_ID`
- `BLOGGER_CLIENT_SECRET`
- `BLOGGER_REFRESH_TOKEN`

The Google OAuth consent must grant `https://www.googleapis.com/auth/blogger`. The refresh token is a private credential: never put it in frontend code, commits, issues, or logs. The workflow checks that all secrets exist, exchanges the refresh token for a short-lived access token, and inserts the post using Blogger API v3.

Run it from **Actions → Publish a post to Blogger → Run workflow**. Start with draft mode and verify the post in Blogger before publishing.

## Current product boundaries
- Public feed reads Blogger's JSON-in-script feed; the blog must be public and its feed enabled.
- Post links and comments lead to Blogger's canonical post/comment surfaces.
- This is not yet multi-user authentication. A public visitor cannot safely publish through a GitHub Actions workflow because dispatch requires repository authorization.
- **Blogger-native profiles:** Flixnet discovers authors from public posts and builds profile cards from Blogger author metadata. This is a feed-derived directory, not a complete Blogger user directory: people without a public post in the loaded feed will not appear. Blogger remains the source of profile identity and canonical profile URLs.
- **Multi-blog federation:** The next publishing step is per-member Google authorization and discovery of blogs the signed-in user owns or authors, then aggregating only public posts from blogs the member explicitly connects. A single shared Blogger blog is not suitable for unlimited membership because Blogger limits blog membership.
- Likes, follows, direct messages, shared notifications, durable reports, and moderation queues are not represented as durable social features yet. They require a shared backend and server-side authorization. Do not represent local browser state as shared social state.
- Public visitors cannot securely publish through GitHub Actions; repository workflow dispatch is an administrator/developer operation, not a public-user publishing API. Never expose Blogger OAuth refresh tokens or client secrets in the frontend.
- Blogger's native comment system remains the comment source of truth.

## Security
No OAuth tokens or API secrets are bundled into the client. Publishing is an authenticated GitHub Actions operation. Review workflow permissions and repository access before inviting contributors.


## Media ownership and upload workflow

Upload image files through [Blogger Media Manager](https://www.blogger.com/mediamanager) or the Blogger post editor. Copy the resulting HTTPS Blogger media URL into Flixnet under Photos & media to register metadata. Flixnet validates that the URL belongs to Blogger image-host domains before recording it. The Worker fetches the original Blogger URL and caches the response at the edge; it never stores a second permanent file. Direct `/api/upload` binary uploads intentionally return HTTP 410 so media cannot silently land in R2. Blogger API v3 documents `posts.insert` as a JSON Posts resource operation and does not document a native file upload field, so the Blogger-native upload step is explicit rather than falsely automated.
