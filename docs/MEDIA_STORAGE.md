# Blogger media storage and ingestion contract

**Status:** Direct in-app image ingestion uses the member-owned Mail2Blogger path. Video publishing is Blogger-first: Testagram prepares a metadata-only draft on the member’s own Blogger blog, the member uploads the original video in Blogger’s native editor, and Testagram synchronizes and verifies the native player. YouTube resumable uploads remain an explicitly optional secondary route. The shared player supports both providers, with Blogger prioritized in discovery. Live Google OAuth, provider acceptance and production acceptance remain required before declaring the flow production-ready.
**Scope:** Public posts, profile avatars/covers, threaded replies, public community discussions, Pages, Marketplace product photos and the Blogger media library. Private-message attachments remain outside public Blogger storage; private-community media is blocked until private storage exists.

## 1. Storage authority and provider boundaries

Blogger remains the canonical binary host for public images and videos uploaded through each member’s own Blogger editor. Testagram prepares a uniquely identified Blogger draft for a new device video; the member uploads the original bytes in Blogger’s native editor, then Testagram synchronizes and verifies the native player before publishing. YouTube is an optional secondary destination only when a member explicitly chooses it; Testagram stores verified provider metadata and playback references, never the video binaries. Testagram sends images through Blogger's documented **Post using email (Mail2Blogger)** product feature and uses the member's own Blogger email-to-post address. The email is sent with the Gmail API's documented `users.messages.send` media-upload URI. This is not a Blogger REST binary-upload endpoint.

Blogger API v3 `posts.insert` remains a JSON post/draft operation; Testagram does not assume it accepts raw media bytes. New device-video uploads use a clearly labelled Blogger draft and the Blogger editor's documented Insert video workflow as the primary path. Testagram does not automate private Blogger editor endpoints, replay browser cookies, or use undocumented upload URLs. Members who explicitly choose the optional YouTube route grant the member-owned YouTube upload scope and use bounded resumable chunks; Testagram never uses a central channel.

The Cloudflare Worker remains the bounded delivery gateway: it validates registered Blogger media and returns only authorized no-store redirects; it does not store or relay the binary bytes. Cloudflare D1 stores ownership, upload state, provider IDs, metadata and stable references only. D1 stores metadata and stable references only, never the media binary. It does not store image/video bytes. For registered Blogger videos, the Cloudflare Worker validates the original Blogger media host and returns a no-store redirect that redirects the browser to the original Blogger CDN URL. The browser fetches video bytes and byte ranges directly from Blogger, so the Worker never relays video bytes or becomes a bandwidth bottleneck. Registered media delivery disables Cloudflare edge/Cache API storage for these binaries. Do not introduce R2, a second binary host, or another storage provider into this flow. The Worker may temporarily hold a tightly bounded request in memory while constructing a small Gmail MIME message; this is transport, not persistent media storage.

## In-app upload contract

The authenticated **POST `/api/media/upload`** route accepts a bounded local image upload, verifies the signed-in member, connected Blogger blog, Gmail identity and required `gmail.send` scope, then sends the image through the member-authorized Mail2Blogger workflow. The source image is bounded to 12 MB and the delivered image to 3 MB. Testagram records only the verified Blogger asset reference and upload reconciliation metadata; Blogger remains the binary host.

The authenticated **POST `/api/media/batch`** route accepts only existing, owner- and blog-bound media asset IDs. The legacy **POST `/api/media`** direct Blogger URL registration route returns **HTTP 410**; callers cannot register arbitrary public URLs as owned assets. Video ingestion remains through Blogger's editor; videos on the Blogger-editor path must be synchronized and verified before attachment. Audio and arbitrary document uploads are not supported yet.

Private-message attachments are intentionally excluded. Public Blogger URLs are never used as private-message delivery, and private-community discussions reject public Blogger media until a genuinely private, authorization-checked storage and delivery system exists.

Official references:
- [Blogger Help — Use email to post to your blog](https://support.google.com/blogger/answer/154172)
- [Gmail API — users.messages.send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send)
- [Gmail API — simple and resumable uploads](https://developers.google.com/workspace/gmail/api/guides/uploads)
- [Gmail API — create and send email messages](https://developers.google.com/workspace/gmail/api/guides/sending)
- [Blogger API — posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert)

## 2. Direct in-app image ingestion

### Member setup

1. Connect the Blogger blog to the signed-in Testagram account.
2. In Blogger, open **Settings → Email → Post using email**.
3. Select **Save emails as draft posts** (never Publish email immediately) and create the unique email-to-post address.
4. In Testagram Settings, authorize Gmail sending for the same Google identity that owns the connected Blogger account. The additional OAuth scope is `https://www.googleapis.com/auth/gmail.send`.
5. Select the connected blog, enter its secret `username.secretword@blogger.com` address and explicitly confirm draft mode. Testagram encrypts the address at rest and never returns it in settings responses.

The Blogger email-to-post address is a posting secret: Google warns that anyone who emails it can post as the blog owner. Keep it private. If it is exposed, rotate it in Blogger and replace it in Testagram. Removing the address or disconnecting Gmail in Testagram deletes the locally stored encrypted settings/token; the member must also revoke Testagram's Google grant in Google Account security settings if they want to revoke the provider-side grant.

### Upload and reconciliation

1. The browser selects a local image, validates the supported type/size and creates a temporary preview. JPEGs up to 12 MB may be resized/compressed locally until the delivered file is at most 3 MB. PNG and GIF are preserved without conversion and therefore must already be 3 MB or smaller.
2. The browser submits the file as multipart form data to the authenticated Testagram Worker. The Worker bounds the request, validates the MIME type against the actual file signature, checks the connected-blog owner, applies per-member rate limits and requires both encrypted Mail2Blogger settings and the Gmail send grant.
3. The Worker creates an owner-scoped idempotent upload job and unique Testagram marker, builds an RFC 822 MIME message with the image attachment and sends it to the saved `@blogger.com` address through Gmail's documented media-upload URI:
   `POST https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media`
   with `Content-Type: message/rfc822`.
4. A successful Gmail response means only that Gmail accepted the message. It does **not** mean Blogger has saved the image. Testagram searches the connected blog's recent drafts for the unique subject marker, rejects ambiguous matches and detects a matching live post as an unexpected immediate-publication failure.
5. After finding exactly one draft, Testagram adds its marker label through the documented Blogger API, fetches that exact post and discovers its Blogger-hosted image reference.
6. The shared verifier checks the provider response, supported MIME type, image signature, Blogger host and connected-blog ownership. Only then does Testagram register the asset in D1 and make it selectable in the media library, profile/avatar, post composer or reply workflow.
7. The browser polls the owner-scoped upload status and refreshes the media library only after verification. An unknown/pending outcome is reconciled before a retry; the client must not send another email just because a response was delayed or lost.

### Supported image formats and limits

- Direct in-app image ingestion: JPEG, PNG and GIF.
- Original JPEG source: up to 12 MB before browser optimization.
- Delivered email attachment: at most 3 MB.
- PNG/GIF larger than 3 MB are rejected rather than silently converted, preserving transparency and animation.
- Testagram's composer allows up to 10 selected photos and applies a 50 MB aggregate local-selection bound. The Worker independently enforces the 3 MB per-image delivered-file limit.
- These are Testagram workflow limits, not Blogger or Gmail account-wide upload guarantees.

## 3. Video ingestion

Google's public Mail2Blogger documentation establishes image attachments, not a supported video attachment-to-Blogger-hosted-video workflow. Testagram therefore never sends local videos through Mail2Blogger.

For the optional secondary YouTube route, Testagram uses the signed-in member’s own YouTube channel. The member explicitly chooses this route and grants the YouTube upload scope; the Worker creates a resumable YouTube upload session and stores its session URL encrypted. The browser sends 8 MB chunks through the Worker, which validates the owner, byte range and exact streamed byte count before forwarding to YouTube. The Worker verifies the returned video ID against the connected channel and polls YouTube until processing is complete. Only a processed, embeddable public video is registered in the public video source table and included in the unified feed; unlisted/private videos remain outside public feeds. The composer also supports a made-for-kids declaration. Uploads are limited by the current Testagram implementation to 2 GB and MP4, WebM or QuickTime MIME types; YouTube’s current account, quota and policy limits remain authoritative.

For Blogger publishing, members can choose their own connected Blogger blog in the same composer and use the Blogger-native editor upload path. Testagram prepares a uniquely identified draft, opens the exact draft in Blogger, and then synchronizes the saved post. The server verifies either a direct Blogger-hosted video with byte-range/signature checks or a tokenized `www.blogger.com/video.g` native player reference. The Blogger-native player is retained as a first-class playback source; it is not converted to a YouTube URL or treated as an obsolete fallback. This route is intentionally editor-mediated because Mail2Blogger documents image attachments, not Blogger video ingestion.

The verifier distinguishes direct Blogger-hosted video URLs from Blogger-native `www.blogger.com/video.g?token=…` embeds. Native embeds are not MP4 URLs and must not be passed through the byte-range video proxy. Direct Blogger video delivery preserves provider ownership: ingestion verifies the source and media metadata, then the browser follows a validated redirect to Blogger. Blogger handles the actual byte-range requests, buffering and seeking. Native video.g embeds remain inside Blogger’s own player.

## 4. Shared orchestration and feature integration

`src/media-upload-orchestrator.ts` and `src/BloggerMediaPicker.tsx` are the shared client entry points. Feature components must not implement their own upload protocol.

- **Profile avatars and covers:** upload local images through Mail2Blogger and select only an owned, verified Blogger-hosted image.
- **Post composer:** send selected images directly through Mail2Blogger; make the member’s own Blogger blog and native editor the primary new-video path. YouTube resumable upload is available only as an explicit optional secondary choice. Persist pending jobs by owner/blog/purpose and reconcile after reload before any retry. Both resulting player types are accepted for Blogger post attachment and Testagram feed playback.
- **Threaded replies:** use the same picker/orchestrator and attach only verified owner-scoped media references.
- **Media library:** direct local image upload uses the same path; refresh and display an asset only after provider verification.
- **Pages:** square logos and cover images use the shared picker and server-side owned-asset IDs.
- **Marketplace:** product photos can be uploaded locally through the shared picker or selected from the verified Blogger media library; product creation submits the media asset ID.
- **Community discussions:** public communities may attach verified public Blogger assets. The Worker rejects such assets for private communities, and private-community reads hide any legacy public attachments.
- **Other public feature surfaces:** consume registered Blogger media IDs and enforce server-side ownership. A local object URL or a Gmail acceptance receipt is never an attachable media asset.

Private-message attachments must not use public Blogger media. Unimported Fediverse attachments remain hosted by their originating servers. When a member explicitly imports an eligible public post and confirms redistribution rights, supported JPEG/PNG/GIF images are copied into that member's connected Blogger blog and become Blogger-hosted only after exact draft and asset verification. Videos can be published to the member's Blogger blog through the native editor or to their own YouTube channel through the resumable path; audio, documents and unsupported image formats remain pending until an approved Google-hosted provider or conversion path is integrated. Followers-only, private, deleted, blocked, moderated, encrypted and private-community media must never be copied into public Blogger storage.

## 5. Implemented routes and data boundaries

- `GET /api/media/mail2blogger-settings?blogId=…`: returns configuration flags only; never returns the encrypted/plaintext posting address or refresh token.
- `PUT /api/media/mail2blogger-settings`: validates the connected-blog owner and explicit draft-mode confirmation, then encrypts the posting address.
- `DELETE /api/media/mail2blogger-settings?blogId=…`: removes one blog's encrypted posting address.
- `GET /auth/blogger/mail2blogger/start`: starts the additional Gmail OAuth flow with PKCE and the `gmail.send` scope.
- `DELETE /api/media/mail2blogger-authorization`: deletes the locally stored encrypted Gmail refresh token and saved Mail2Blogger addresses and clears the in-memory token cache.
- `POST /api/media/upload`: authenticated, bounded multipart image ingestion through Gmail → Blogger Mail2Blogger. It does not upload to a Blogger API binary endpoint.
- `POST /api/media/upload-session`: metadata-only Blogger draft preparation for the editor-based video path.
- `GET /api/media/upload-status?key=…`: owner-scoped idempotent status and provider reconciliation; returns verified media only after Blogger verification.
- `GET /api/media/blogger-drafts?blogId=…&status=draft|live|scheduled`: lists bounded Blogger post metadata for the selected connected blog.
- `POST /api/media/draft-sync`: revalidates the selected post and synchronizes supported Blogger-hosted media references.
- `GET /api/media?blogId=…`: returns the signed-in owner's registered media metadata for the selected blog.
- `POST /api/media`: disabled (HTTP 410); clients cannot register arbitrary URLs. Media must arrive through the supported ingestion/synchronization workflow.

The upload ledger records the ingestion method, provider marker/message/post identifiers, request fingerprint, MIME type, filename, byte count, owner, blog and status. The encrypted Mail2Blogger address and Gmail refresh token are stored separately from the media metadata. No binary bytes are stored in D1.

## 6. Security, failure recovery and production gates

- Bind the Gmail OAuth identity to the signed-in Testagram member's existing Google subject; reject account mismatches and missing `gmail.send` scope.
- Encrypt the Gmail refresh token and Mail2Blogger address at rest using the existing application encryption key. Never log, echo or expose either secret to the browser.
- Restrict recipients to the authenticated owner's saved `@blogger.com` address and require connected-blog ownership on every upload.
- Validate multipart size, MIME allowlist, actual image signature, filename, alt text and idempotency key on the server. Rate-limit settings and upload routes.
- Treat Gmail's message ID as a delivery receipt, not proof of Blogger ingestion. Require exactly one matching Blogger draft and an owner-verified Blogger media URL before attaching.
- If Blogger is configured to publish email immediately, a matching live post is marked failed. Testagram cannot guarantee that the post was never briefly visible. The member must set and retain Blogger's draft mode before enabling this integration.
- Unknown network outcomes remain reconcilable. Never rotate a key or resend an email while the original provider outcome is uncertain.
- Do not deploy the Worker until the production Google OAuth consent configuration includes the required sensitive scope, Gmail API is enabled for the production Google Cloud project, and an authorized test account has completed the real Blogger draft-mode acceptance flow.

## 7. Regression and live acceptance

Automated coverage includes MIME construction and attachment encoding, supported MIME/signature checks, address/filename validation, same-Google-account OAuth binding, encrypted-secret boundaries, upload limits, idempotency/retry behavior, marker reconciliation, ambiguous/live-post handling, shared orchestrator behavior and feature-surface integration.

A real authenticated acceptance test is still required on a dedicated non-production Blogger blog:
1. Verify Blogger's **Save emails as draft posts** setting and configure the secret address in Testagram.
2. Authorize Gmail sending with the same Google identity that owns the connected blog.
3. Upload a small JPEG, PNG and GIF from Android Chrome and desktop Chrome.
4. Confirm Gmail acceptance is followed by exactly one Blogger draft, marker reconciliation and a verified Blogger-hosted image in the Testagram media library.
5. Test delayed responses, repeated taps, reloads, rate limits and a lost Gmail response; prove retries do not create duplicate Blogger posts.
6. Confirm an unexpected live post is detected and never attached as a verified asset.
7. Upload a short video through Blogger's editor, synchronize its draft and verify direct/native playback on Android and desktop.
8. Attach verified media to a profile, a Testagram post and a threaded reply; confirm owner isolation and correct feed/profile rendering.

Until these provider-backed tests pass, the implementation must not be described as production-verified.

## In-app image upload formats

The composer accepts JPEG, PNG, GIF, static WebP and static AVIF images up to 12 MB per source file. JPEGs are progressively resized and compressed to the 3 MB Mail2Blogger attachment ceiling. Static WebP/AVIF are converted locally to JPEG because the provider email-post path accepts JPEG/PNG/GIF; transparent pixels are flattened onto white. Animated WebP/AVIF are rejected with a clear instruction to export as GIF, avoiding silent frame loss. PNG and GIF are preserved byte-for-byte and therefore must be 3 MB or smaller. Videos remain on the separately documented Blogger-editor upload path; a prepared draft is never reported as an uploaded video.
