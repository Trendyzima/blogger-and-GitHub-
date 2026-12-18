# Google OAuth verification — Blueski / Testagram

## Why users see the warning

The production Google consent flow is requesting sensitive Google API access before Google has approved the OAuth project and the exact scopes in use. A warning is expected until the project has completed Google's applicable verification. It is not a Blogger discovery error and cannot be removed by changing frontend copy, redirect URLs, or DNS.

The consent screen in the reported capture identifies the app as `blueski.top` and shows the Google project/developer contact `nahashonnyaga794@gmail.com`. The signed-in account shown in the first capture is `testagramreels@gmail.com`. These are different roles: the former is the Google Cloud project contact/owner identity shown by Google, while the latter is the account authorizing the connection. Do not silently change either identity. Confirm that the Cloud project is controlled by the legitimate Testagram operator before submitting verification.

## Canonical product ownership

Only `Trendyzima/blogger-and-GitHub-` (TESTAGRAM-MAIN) owns the Blueski web app, Worker, D1, production OAuth routes, privacy/terms pages and release. The other five approved repositories are integration consumers/contracts only; they do not own OAuth branding, secrets or production runtime. See [REPOSITORY-OWNERSHIP.md](REPOSITORY-OWNERSHIP.md). Do not create a second Google Cloud project or replace OAuth clients as a workaround.

## Runtime scope inventory (reviewed from Worker routes)

| Flow | Requested scopes | Product purpose | Consent timing |
|---|---|---|---|
| Google sign-in (`/auth/google/start`, mobile equivalent) | `openid email profile` | Authenticate the member and create the Testagram session. No Blogger or Gmail access is requested for sign-in. | At sign-in |
| Blogger connection (`/auth/blogger/start`) | `openid email profile https://www.googleapis.com/auth/blogger` | Discover all blogs visible to the member's Google account, verify the account identity and publishing role, and publish/synchronize through blogs the member owns or can author. | Only when member connects Blogger |
| Optional Mail2Blogger image delivery (`/auth/blogger/mail2blogger/start`) | `openid email profile https://www.googleapis.com/auth/gmail.send` | Send only the image the member explicitly selects to the secret Mail2Blogger address they configured for their own connected blog. The app does not read inbox messages, contacts or mailbox contents. | Only when member enables this optional image-upload feature |
| YouTube (separate optional integration) | `YOUTUBE_READONLY_SCOPE` (see Worker constant) | Discover public uploads from the member's connected channel. This is not required for Blogger or sign-in. | Only when member connects YouTube |

The Worker deliberately uses separate authorization routes for Blogger and Gmail sending. Do not combine `gmail.send` into sign-in or Blogger authorization. Keep checking the actual granted scopes after token exchange and fail closed when a required scope is absent. Do not add broader Gmail scopes such as `gmail.readonly`, `gmail.modify` or `mail.google.com`.

## Required Google Cloud configuration and verification work

This is a project-owner action in Google Cloud Console; GitHub cannot publish the OAuth app or approve scopes on Google's behalf.

1. Open the existing Google Cloud project that owns the production OAuth client used by `BLOGGER_CLIENT_ID` (read the value only in the secret manager/Cloudflare settings; never paste it into a repository, issue, log or this document).
2. In Google Auth Platform → Branding, ensure the public app identity is **Testagram Social** (not a misleading Google-product name), the support email is `testagramreels@gmail.com`, and the homepage is `https://blueski.top/`.
3. Set the privacy policy to `https://blueski.top/privacy/` and terms to `https://blueski.top/terms/`. Both must be public, accessible without sign-in, hosted on the same verified domain as the homepage, linked from the homepage, and consistent with the app's actual data practices.
4. Verify ownership of `blueski.top` in Google Search Console, then add `blueski.top` as the authorized domain in Google Auth Platform. Keep production redirect/origin entries exact; do not add wildcard origins or unrelated domains.
5. In Google Auth Platform → Data Access, select every scope actually requested by every OAuth client in this Google Cloud project. At minimum, reconcile the sign-in scopes, Blogger scope and optional Gmail send scope listed above with the live Worker and the Google Console list. Remove unused scopes from the Console; do not claim approval for scopes that are not listed.
6. In Audience, use External for a public social platform. Testing is only for a limited test-user phase and is not a public-launch substitute. Publish to production only when the operator is ready for public use and the verification materials are complete.
7. In Verification Center, submit brand verification and the applicable sensitive-scope/data-access verification. Google requires accurate brand/domain/privacy details, scope-by-scope justification and a demonstration video of the real authorization and use of each sensitive scope. Respond to review messages sent to the configured project-owner/editor contacts.
8. Do not tell members to bypass the warning by clicking an “unsafe” link. Until Google approves the app/scopes, clearly treat the OAuth connection as an unverified beta and restrict access to explicitly approved test users where the project remains in Testing.

## Scope justification text for the Google submission

### Blogger API scope — `https://www.googleapis.com/auth/blogger`

Testagram Social is a social publishing and discovery platform. A member explicitly chooses to connect their Google Blogger account so Testagram can enumerate the blogs visible to that account, verify each blog's role and ownership, and publish/synchronize posts only to blogs for which the member has an authorized publishing role. Testagram uses the scope to provide the Blogger connection, member-owned publishing, media reconciliation and unified social-feed features requested by that member. It does not publish member content to a shared platform-owned blog. The member can disconnect/revoke access. The service stores encrypted refresh credentials and limited post/blog metadata needed to operate the connection; Blogger remains the canonical host for the member's posts and media.

### Gmail send scope — `https://www.googleapis.com/auth/gmail.send` (optional)

This permission is requested only after a member chooses the optional direct in-app Blogger image-upload feature. The member selects an image and configures the destination Mail2Blogger address for their own blog. Testagram sends that selected image as an email attachment to that exact destination so Blogger can create a draft and host the image. Testagram does not read, search, list or modify the member's mailbox, messages or contacts. The feature is optional; video publishing and ordinary Blogger synchronization do not require this Gmail permission. The member can disconnect the Gmail sending integration.

### Sign-in scopes — `openid email profile`

These scopes establish the member's Google identity and provide the basic profile/email attributes used to create and secure a Testagram account. They are requested independently from Blogger and Gmail permissions.

## Demo-video evidence checklist

Record the production web app on `https://blueski.top` using a clean test account and show:

- The homepage, product identity, footer links to Privacy Policy and Terms, and the same policy URLs configured in Google Auth Platform.
- Sign-in requesting only `openid email profile`, followed by the signed-in Testagram account.
- The member intentionally opening Blogger connection, the Google consent screen and the resulting discovery of their existing blogs.
- The member selecting an owned/author blog and a real member-owned publishing/sync action; show that Testagram does not use a central Blogger blog.
- The separate optional Gmail authorization only after opening the image-upload feature; show a user-selected test image delivered to that member's own Mail2Blogger address and the resulting Blogger draft/image reconciliation.
- The in-app disconnect/revoke path and the explanation of what happens to stored authorization data.

Use test accounts and non-sensitive sample content. Do not expose OAuth client secrets, authorization codes, access/refresh tokens, private Mail2Blogger addresses, personal email contents or unrelated account data in the recording.

## Release acceptance

- [ ] Google Search Console confirms ownership of `blueski.top`.
- [ ] Public homepage, privacy and terms pages load without authentication and link to one another consistently.
- [ ] Google Cloud authorized domain and exact redirect URIs match the production Main deployment.
- [ ] Console scope inventory exactly matches all live OAuth requests; no unneeded scope remains.
- [ ] Sign-in works without Blogger/Gmail consent.
- [ ] Blogger connection works without Gmail send consent.
- [ ] Optional Gmail send works only after explicit opt-in and does not access mailbox-reading APIs.
- [ ] Google marks brand verification and all requested sensitive scopes approved/published.
- [ ] A fresh, non-tester account completes OAuth without an unverified-app warning.
- [ ] Production web and Flutter flows remain on Main's versioned API contract.

**Important:** A GitHub merge, passing CI, correct privacy policy, or successful test-user OAuth does not mean Google has verified the project. Only Google's Verification Center can approve and publish the brand/scope verification.
