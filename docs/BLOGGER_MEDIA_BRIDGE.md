# Testagram Blogger Media Bridge — native-editor proof of concept

## Current contract

Blogger remains the canonical binary store for Testagram-authored images and videos. Testagram's Blogger API integration can create and read posts, but Blogger API v3's public `posts.insert` method does not document a binary media upload protocol. Generic `uploadType` setters in generated client libraries are not evidence that the Blogger method accepts file bytes.

The supported proof-of-concept therefore uses Blogger's own editor for the binary transfer:

1. A signed-in Testagram user chooses a video locally and writes a caption.
2. Testagram creates an unpublished Blogger draft through the existing authenticated Blogger API publishing route and its idempotency ledger.
3. Testagram opens the official editor URL for that exact draft (`https://www.blogger.com/blog/post/edit/{blogId}/{postId}`).
4. The user selects the video again in Blogger's native editor and saves the draft. The local preview file is not transferred by Testagram and must not be represented as uploaded.
5. The user returns to Testagram and selects **Sync saved Blogger draft**.
6. Testagram fetches the draft with the user's OAuth token, verifies the blog belongs to the signed-in user, and inspects only the returned HTML for direct Blogger media references and the Blogger native video player iframe pattern.
7. A direct Blogger media URL can be selected for the existing media registration verifier. A native Blogger video player embed is reported separately; it is not mislabeled as a direct binary URL and remains subject to a live playback compatibility test before it is published as a Testagram video.

## Security properties

- No Google cookies, session tokens, private upload endpoints, or undocumented request signatures are extracted or replayed.
- The draft-sync endpoint requires a Testagram session, checks ownership through `connected_blogs`, rate-limits requests, uses the user's OAuth access token, rejects redirects, and bounds the Blogger response size.
- Draft HTML parsing accepts only HTTPS direct media on Blogger media hosts and the exact `https://www.blogger.com/video.g?token=...` iframe shape. Other iframe hosts, credentialed URLs, non-HTTPS URLs, and lookalike domains are rejected.
- The bridge returns references and metadata only. It does not copy binary data into D1, R2, Worker storage, Cache API, or another Testagram storage provider.
- Draft creation is idempotent in the browser using the same `Idempotency-Key` across an uncertain retry.

## Known limitations / proof still required

- The user currently has to choose the same local video again in Blogger's editor. Testagram does not transfer the selected browser File object into Blogger.
- No dedicated non-production Blogger blog ID or OAuth-backed test account was available in this implementation environment, so no live video upload, draft HTML inspection, or delayed playback test has been claimed.
- Blogger may return a native player iframe rather than a direct MP4/WebM URL. The bridge detects that exact known embed pattern but does not yet claim the iframe is suitable for Testagram's autoplay Reels player or ActivityPub attachment export.
- Do not enable a direct binary upload endpoint unless Google documents support or a separately authorized, policy-compliant test proves a stable supported capability. `/api/upload` remains disabled.

## Regression tests

Run `npm run test:blogger-media-bridge` for draft media extraction, hostile URL rejection, response bounds, route ownership checks, and composer handoff/sync UI. Run `npm run test:federation-media` for Blogger-originated ActivityPub image/video attachments and remote-origin media display.
