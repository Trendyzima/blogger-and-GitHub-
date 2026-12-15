# Real Blogger account acceptance — Testagram

This runbook is the release acceptance procedure for member-owned Blogger publishing. A successful build, mocked OAuth test, Blogger API response, or Gmail delivery receipt is not proof of a completed video upload.

## Identity precondition

1. Sign in to Testagram with a Google account whose email is verified.
2. Open Blogger connection from that same Testagram session.
3. Select the exact same Google account in Google's account chooser.
4. Confirm the callback accepts the connection only when both the immutable Google subject and normalized verified email match the Testagram session.
5. Repeat with a second Google account. The connection must be rejected and must not add or replace connected blogs, tokens, media jobs, or ownership records.
6. Confirm existing cached Blogger and Gmail grants are rejected if the persisted Blogger identity no longer matches the Testagram account.

## Real-account test sequence

Use a dedicated test blog owned by the test Google account. Do not use another member's blog or the platform editorial account.

1. **OAuth:** authorize Blogger and confirm the callback returns a connected state.
2. **Blog discovery:** confirm the connected-blog discovery surface returns only writable blogs discovered for that exact Google identity. Confirm a second account's blog is absent.
3. **Draft synchronization:** create a draft in Blogger, synchronize it in Testagram, and compare blog ID, post ID, title, status and owner.
4. **Published synchronization:** publish a separate post in Blogger, synchronize it, and confirm its canonical URL, post ID and published status.
5. **Prepare video handoff:** in Testagram's composer select a real MP4 and a connected owned blog. Confirm the upload session is metadata-only and returns a unique provider marker plus the Blogger editor destination. Confirm Testagram does not claim that the MP4 bytes have already reached Blogger.
6. **Native editor upload:** open the member's Blogger native editor, upload the actual MP4 through Blogger's editor, save the post as a draft, and confirm the media is processed and visible in Blogger's own preview/editor.
7. **Post reconciliation:** return to Testagram and synchronize the exact post. Confirm the unique marker, blog ID, post ID and owner all match the upload job; reject ambiguous or multiple matches.
8. **Native player verification:** inspect the saved Blogger post HTML and confirm it contains the native Blogger video player/embed URL. Verify the player URL is not replaced with a guessed direct MP4 URL.
9. **Testagram feed discovery:** refresh the shared feed and video feed. Confirm the discovered item maps to the exact creator, connected blog, Blogger post and native player token.
10. **Inline playback:** on Android Chrome and desktop, verify user-initiated play, pause, seek, sound, fullscreen, portrait/landscape sizing, scroll focus and off-screen pause behavior.
11. **Ownership isolation:** sign in as a second Testagram account and confirm it cannot attach, sync, edit or register the first creator's media. Confirm the feed still attributes the post to its owner.
12. **Recovery:** test a temporarily unavailable Blogger API, expired authorization, delayed video processing and a repeated sync. Confirm bounded retry/recovery without duplicate posts or cross-account attachment.

## Evidence to record

For each run record the date, environment, Testagram account email (redact in shared logs), Google subject fingerprint (never the raw subject), connected blog ID, Blogger post ID, upload job ID, provider marker, native player URL host/path (never the private token), device/browser, and each pass/fail result.

Never record access tokens, refresh tokens, Mail2Blogger secret addresses, cookies, private player tokens, or raw authorization responses in CI artifacts or issue comments.

## Acceptance gates

- **Identity:** exact same verified Google subject and email; mismatch tests fail closed.
- **Discovery:** only blogs accessible to the authenticated owner are returned.
- **Synchronization:** drafts and published posts reconcile to exact provider IDs.
- **Video ingestion:** the actual MP4 is uploaded in Blogger's native editor; a metadata-only Testagram session is not counted as uploaded media.
- **Playback:** the saved native Blogger player is discovered and plays inline in the Testagram feed.
- **Ownership:** every media asset, upload job and post remains scoped to the creator and connected blog.
- **Recovery:** retries are idempotent and never silently change owner or destination.

A release may claim real Blogger acceptance only after every gate above has evidence from a real Google/Blogger account. If a real account or device is unavailable, report that gate as unverified rather than substituting a mocked test.