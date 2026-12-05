# Flixnet Social — Blogger-first

Blogger is the canonical content and media platform. This repository contains the social-reading interface, build pipeline, and explicitly dispatched publishing automation.

## Architecture
- **Blogger** stores canonical posts, HTML content, images, labels, comments, archives, and public URLs.
- **Flixnet** reads Blogger's public JSON feed and presents a responsive social feed and discovery interface.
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
- Likes, follows, private messages, user profiles, and real-time notifications are not represented as durable social features yet. They need an identity and persistence design that respects the Blogger-first constraint; the UI must not pretend browser-local state is shared.
- Blogger's native comment system remains the comment source of truth.

## Security
No OAuth tokens or API secrets are bundled into the client. Publishing is an authenticated GitHub Actions operation. Review workflow permissions and repository access before inviting contributors.
