# Testagram Blogger Media Bridge

**Status:** Combined Blogger publishing uses the creator's own connected blog as the canonical post and media store. Text-only posts are created through Blogger API v3. For newly uploaded media, Testagram verifies an owner-scoped Blogger media asset and its original upload draft, then patches that exact draft with the final title, text, images and native Blogger video embed. When the creator chooses Publish, Testagram publishes that same Blogger post; it does not create a second post for the final caption. That upload draft becomes the canonical post. For media already in the creator's Blogger library or an older Blogger post, Testagram verifies ownership and embeds the Blogger-hosted reference in a new post without modifying the original post. Direct in-app image ingestion is implemented through Blogger's documented **Post using email (Mail2Blogger)** workflow. Video ingestion remains on Blogger's native editor: videos are uploaded by the creator through Blogger's native editor, then synchronized and verified; Testagram does not claim a direct video-binary upload API. D1 stores ownership, upload lifecycle and synchronization metadata only, never media bytes.

## One canonical post for text and media

When a creator attaches newly uploaded media, the browser sends the selected upload asset ID to the publishing Worker as sourceMediaAssetId (a freshly uploaded video is preferred when the post contains one). The Worker does not trust that browser reference by itself. It resolves the asset through the creator-owned media_assets row and its verified media_upload_jobs record, then fetches the exact Blogger post by the saved provider post ID. It checks the connected blog ID, original Testagram upload label, draft status, and that the exact verified Blogger media URL is present both in the upload draft and in the final post content. Existing/imported Blogger media is verified against the creator's connected blog and embedded into a new post; Testagram never patches an unrelated older post.

The Worker then uses the documented Blogger posts.patch method to update that existing draft with the final title, caption/body, all selected Blogger-hosted media references, labels and an idempotency marker. For a publish action it calls the documented posts.publish method on that same post ID. For a save-as-draft action it leaves the patched post as a draft. This prevents the former two-post outcome where the media upload draft and the final text post could drift apart.

If the Worker loses the response after the patch or publish, the idempotency ledger and retained upload marker let it re-fetch the exact source draft/post and reconcile the same post rather than inserting a duplicate. If the source media, owner, blog, marker or Blogger draft cannot be proven, publishing fails closed. Other image upload drafts are retained; Testagram does not delete creator Blogger content as cleanup.

Official method references: [Blogger posts.patch](https://developers.google.com/blogger/docs/3.0/reference/posts/patch) and [Blogger posts.publish](https://developers.google.com/blogger/docs/3.0/reference/posts/publish).

## Connecting a Blogger account

A member signs in to Testagram with a verified Google identity, then connects Blogger using that same Google account and verified email. The OAuth callback verifies the immutable Google subject, normalized verified email, granted Blogger scope, PKCE/state binding and a durable refresh token before saving the connection. Gmail authorization for Mail2Blogger image delivery is also bound to that same verified Google identity and email. Refresh tokens remain encrypted at rest.

Testagram records the verified Google identity associated with the Blogger grant and displays the connected account email alongside discovered blogs. Reauthorization cannot silently replace a member's connected Blogger account with a different Google account. The member can refresh the blog list or create a Blogger blog under that same Google account and return to Testagram for discovery.

Google's OAuth documentation: [Blogger API authorization](https://developers.google.com/blogger/docs/3.0/using) and [web-server OAuth, offline access and incremental authorization](https://developers.google.com/identity/protocols/oauth2/web-server).

## Supported Google ingestion paths

### Blogger REST API v3

Blogger API v3 \`posts.insert\` creates a post from a JSON \`Post\` resource. Its published method reference does not declare \`supportsMediaUpload\`, \`mediaUpload\`, \`uploadType\` or \`uploadProtocol\` for this method. Generic upload setters in generated client base classes are not proof of method-level media-upload support. Testagram must not send raw binary to \`posts.insert\` using an assumed multipart protocol or an undocumented upload URL.

See the [posts.insert reference](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), [Blogger v3 discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest), [Posts resource](https://developers.google.com/blogger/docs/3.0/reference/posts), and [Blogger API guide](https://developers.google.com/blogger/docs/3.0/using).

### Blogger Post using email (Mail2Blogger)

Blogger officially supports creating posts by email and attaching images to those emails. Testagram uses that documented product capability for direct image ingestion:

1. The member enables **Settings → Email → Post using email** for their Blogger blog.
2. The member chooses **Save emails as draft posts**, not immediate publication, and creates a secret Blogger email-to-post address.
3. The member separately authorizes Testagram to send email using the Google \`gmail.send\` OAuth scope.
4. Testagram stores the Mail2Blogger address encrypted with the existing AES-GCM application encryption key. The address is never returned to the browser after saving.
5. The browser sends the selected local image as multipart form data to Testagram. The Worker bounds the request, checks the declared MIME type against the actual file signature, checks ownership of the connected Blogger blog, and enforces a 3 MB delivered-image limit (JPEG source files up to 12 MB are optimized in the browser before transfer).
6. The Worker builds an RFC 822 MIME email with the image attachment and sends it through Gmail API's documented media-upload URI, \`POST https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media\`, using \`Content-Type: message/rfc822\`. The recipient is restricted to the saved \`@blogger.com\` address for that member and blog.
7. The email subject contains a unique Testagram marker. Testagram searches the connected blog's drafts for exactly one matching post, adds the marker as a Blogger label through the Blogger API, and then fetches that exact post.
8. The shared media verifier accepts the asset only after it discovers one unambiguous Blogger-hosted image URL and verifies the provider response, MIME type, image signature and connected-blog ownership. D1 stores metadata and ownership, never the image bytes.

Official references: [Blogger Help — Add images and videos](https://support.google.com/blogger/answer/41641), [Gmail API — users.messages.send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.send), [Gmail API — upload attachments](https://developers.google.com/workspace/gmail/api/guides/uploads), [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes), and [Blogger API — posts.list](https://developers.google.com/blogger/docs/3.0/reference/posts/list).

**Important security property:** a Mail2Blogger address is a posting secret. Anyone who obtains it may be able to post to the blog as its owner. Testagram encrypts it at rest, does not echo it in API responses, restricts recipients to Blogger's domain, and allows the member to remove the saved address. If the address is exposed, rotate it in Blogger and replace it in Testagram.

**Important publication property:** Blogger controls whether Mail2Blogger messages become drafts or publish immediately. Testagram cannot read that Blogger UI setting through the documented API. The member must explicitly confirm that Blogger is set to **Save emails as draft posts** before configuring the address. If a message is unexpectedly published, Testagram detects the matching live post and marks the upload failed, but it cannot guarantee that the post was not publicly visible before detection. Never configure this integration for a blog unless draft mode has been set and checked.

### Video uploads

Blogger's editor supports uploading videos from a user's device. Google's public Mail2Blogger documentation does not establish a reliable video attachment-to-Blogger-hosted-video contract. Testagram therefore continues to prepare a Blogger draft and requires the member to upload videos using Blogger's editor. Do not send video files as email attachments and claim they were stored as Blogger video assets.

Blogger may optimize or compress uploaded images; Testagram verifies the resulting Blogger-hosted file rather than requiring byte-for-byte equality with the local image. See [Blogger Help — Add images and videos](https://support.google.com/blogger/answer/41641).

## Implemented member workflow

### Direct image upload

1. Connect the member's Blogger blog in Testagram.
2. In Settings → Direct Blogger image uploads, authorize Gmail sending. This is a separate Google permission from Blogger publishing.
3. In Blogger Settings → Email → Post using email, choose **Save emails as draft posts** and create the secret address.
4. Paste the address into Testagram for the selected connected blog and confirm draft mode.
5. Choose a local image in the shared media picker used by profile avatars and covers, post composer, threaded replies, media library, Page logos/covers or Marketplace product photos. Testagram sends it through Mail2Blogger; the member does not need to open Blogger's editor.
6. Testagram reconciles the email-created Blogger draft, verifies the unique marker and exact Blogger-hosted image, and adds the verified asset to the feature's media selection.
7. A profile avatar remains unchanged until the member saves profile changes. Posts and replies can attach only the verified media asset.

### Video upload and importing existing Blogger media

1. Choose a local video to prepare a marked Blogger draft.
2. Open the draft in Blogger and use its native Insert video control to upload the file.
3. Save the draft, return to Testagram and verify/synchronize the exact post.
4. Existing Blogger drafts, published posts and scheduled posts can also be imported through the explicit draft-sync workflow, subject to connected-blog ownership checks.

## Shared orchestration and reliability

- All local file upload surfaces use \`src/media-upload-orchestrator.ts\`; features must not invent separate upload protocols.
- Image delivery uses a per-file idempotency key scoped to the same immutable File object, connected blog and alt text. Repeated attempts do not send another email when an existing upload job is present.
- The Worker creates the D1 upload job before sending. If Gmail's response is ambiguous, the job remains \`unknown\`; Testagram searches Blogger for the unique marker before any new send. It does not blindly replay an ambiguous email send.
- The Gmail refresh token and Mail2Blogger address are encrypted at rest. The Gmail send grant is stored separately from the Blogger publishing grant.
- The Worker never logs the Mail2Blogger address, email MIME content, local image bytes, OAuth tokens or raw Gmail request body.
- A Mail2Blogger email receipt is not considered a successful media upload. The job becomes \`verified\` only after the corresponding Blogger draft and hosted image have passed the existing media verification path.
- Ambiguous draft markers, multiple matching posts, invalid media signatures, untrusted URLs and unverified assets are never silently accepted.
- D1 stores upload lifecycle, provider message IDs, ownership and media metadata only. It does not store media binaries.
- Cloudflare remains a routing/proxy/cache layer, not the permanent media store.

## Publishing capability contract

The Worker capability endpoint advertises the supported combined workflow:

- `nativeTextPublishing: true` — text posts can be created and published to the selected creator-owned Blogger blog.
- `nativeMediaPublishing: true` — Blogger-hosted images and videos can be attached to creator-owned Blogger posts using the supported workflows below.
- `bloggerImagePublishing: true` — direct in-app image delivery and provider verification.
- `bloggerVideoPublishing: true` — native Blogger video upload through the Blogger editor, followed by Testagram synchronization and verification.
- `bloggerVideoDirectUpload: false` — no documented public Blogger API currently supports direct video binary upload from Testagram.
- `bloggerVideoEditorHandoff: true` — Testagram prepares the exact owner-scoped draft and opens it in Blogger's native editor for video insertion.
- `combinedTextAndMediaPublishing: true` — text, images and a verified native Blogger video can be combined in a single Blogger post.
- `mediaStorage: "creator-owned-blogger"` — the creator's Blogger blog remains the canonical media host.

A capability being available does not mean every transfer is fully automatic. The UI must distinguish image transfer from the editor-mediated video step and must never treat a local preview or prepared video draft as an uploaded asset.

## Current operational limits

- Direct in-app Mail2Blogger ingestion: JPEG, PNG and GIF images up to 3 MB after normalization (JPEG source files up to 12 MB are optimized in-browser).
- Direct in-app video ingestion: not enabled; use Blogger's native editor.
- The 3 MB delivered-image limit is a Testagram safety choice that keeps the RFC 822 message below Gmail's documented 5 MB simple-upload example; it is not a Google/Blogger published file-size limit.
- Gmail API sending requires the Gmail API to be enabled for the Google Cloud project and the OAuth client to be authorized for the \`gmail.send\` scope. Google OAuth consent and verification requirements apply before the feature can be used broadly by external members.
- Testagram cannot verify Blogger's draft-mode setting via Blogger API. It requires the member's explicit attestation and detects, but cannot prevent, an incorrectly configured immediate-publication setting.
- Blogger's editor remains the supported video ingestion surface; do not use undocumented Blogger editor endpoints, replay browser cookies, or claim a generic multipart Blogger REST upload.
- A successful media verification proves that the URL passed current retrieval checks. It does not prove universal playback on every browser or permanent availability forever. Private community discussions must remain text-only until private media storage exists.
- Blogger image optimization can change image bytes. Do not use native image ingestion as a ciphertext transport.
- Native video embeds are not direct video files and cannot be decrypted by Testagram's E2EE client.
- Existing Blogger media is legacy plaintext media. Do not attach it to a feature that promises E2EE.

## Blogger Content Policy integration

**Policy authority:** Blogger's Content Policy and Blogger's own enforcement systems govern what Blogger accepts and may retain. Testagram must not replace that policy with a stricter, home-grown classifier on the Blogger-native upload path.

The integration follows these rules:

1. **Ordinary media:** do not impose a special adult-content restriction on ordinary images or videos. Continue to validate the actual media reference, MIME/signature, URL host, retrieval behavior and ownership as described below.
2. **Adult content Blogger permits:** Blogger's policy permits some adult themes, nudity and sexual activity when the blog is marked as adult in Blogger settings and the required warning interstitial is shown. Testagram must not automatically reject such media solely because a classifier or keyword heuristic labels it as nudity/adult. Blogger's adult-content setting is a blog-level setting; do not describe it as a per-file or per-post warning.
3. **Content Blogger prohibits:** do not design a bypass around Blogger's policy. Blogger prohibits non-consensual private nude, sexually explicit or intimate/sexual imagery, child sexual abuse and exploitation, and other prohibited categories in its policy. Blogger is the native upload and enforcement authority for this path. Testagram must not intentionally republish or promote material known to violate those requirements.
4. **No false claim of pre-upload moderation:** when a member sends an image through Mail2Blogger or uploads a video through Blogger's editor, Blogger receives the file before Testagram's reconciliation endpoint can inspect the resulting draft. Media verification is post-ingestion import/registration; it is not a pre-upload scanner, and Testagram cannot truthfully claim that it blocked a file before Blogger received it.
5. **No invented API setting:** the documented Blogger API v3 Blog resource does not expose a documented adult-content setting or a supported API operation to toggle it. Do not infer the setting from post HTML or silently mutate blog settings. The blog owner must configure and verify the Adult content option in Blogger Settings when applicable.
6. **Shared-blog consequence:** because the warning is blog-level, enabling it on a shared Blogger blog can affect visitors to the entire blog, not just the individual Testagram post or asset. The connected blog owner must understand this before using that blog for content Blogger classifies as adult.
7. **Policy changes:** re-check the live Blogger Content Policy when updating this integration. As of this implementation review, Blogger's current policy and its announced December 16, 2026 update both allow qualifying adult content subject to the adult-blog warning and prohibit NCEI and child sexual exploitation. Do not hard-code a permanent copy of Google's policy or treat a future policy change as already effective.

Official policy references:
- [Blogger Content Policy](https://www.blogger.com/content-policy)
- [Blogger Help: Control access to your blog / adult content warning](https://support.google.com/blogger/answer/42673)
- [Blogger Help: Add images and videos](https://support.google.com/blogger/answer/41641)
- [Blogger API v3 Blogs resource](https://developers.google.com/blogger/docs/3.0/reference/blogs)

### Blogger account ownership and moderation scope

Testagram must not behave as a crawler or administrator for the Blogger platform. A member's OAuth connection authorizes only the Blogger operations granted by Google and the specific connected blog/post operations implemented by this integration; it does not grant authority over every Blogger account or every unrelated blog.

- Never enumerate or scan every Blogger account for nudity.
- Never bulk-delete Blogger media based on filename tags, HTML markers, URL patterns or classifier guesses.
- Draft-sync processes only the specific saved post requested by an authenticated member for a blog whose ownership/access has been checked. It imports and validates references; it does not moderate the entire blog.
- If a report concerns a Blogger-hosted original, direct the reporter to Blogger's official reporting channel. Google decides whether its policy was violated and what enforcement action applies.
- Testagram may review reports and restrict content from Testagram surfaces within its own authority. That does not delete the Blogger-hosted original. Any action against Blogger storage must be performed by the blog owner through Blogger's supported controls or by Google under its policies.
- The member-facing explanation is published at [Blogger Media & Content Policy](/blogger-media-policy/). Keep that page aligned with Google's live policy; do not represent it as Google's policy or legal advice.

### Important moderation boundary

The current Mail2Blogger image/editor video bridge does **not** perform visual sexual-content detection, age estimation, consent verification, or automated CSAM detection. Those are not safe to approximate with filename, MIME, HTML, keyword or simplistic image heuristics. Do not add a weak local classifier and describe it as enforcement. Blogger's own policy enforcement remains authoritative for uploads made in Blogger. Testagram can separately provide reporting, moderation and account-level safety controls, but those require their own reviewed implementation and must not be represented as a pre-upload Blogger gate.

## Current Testagram behavior

1. The profile avatar, post composer and threaded-reply image paths send local images through \`POST /api/media/upload\`, which delivers them through the member's configured Blogger Mail2Blogger address using the Gmail API.
2. The Mail2Blogger Worker validates the connected blog, encrypted address configuration, Gmail send grant, MIME type, binary signature, request size, and idempotency fingerprint before sending.
3. A successful Gmail send receipt is **not** a verified Blogger media asset. The job remains pending until Testagram discovers exactly one matching Blogger draft, labels the draft with the unique marker, fetches that exact post, and verifies one Blogger-hosted image URL.
4. \`POST /api/media/upload-status\` performs bounded reconciliation. Ambiguous email sends are not blindly replayed; ambiguous draft markers and multiple matching drafts are not accepted. If Blogger unexpectedly publishes the email instead of saving a draft, Testagram marks the job failed and informs the member; it cannot guarantee that the live post was not visible before detection.
5. The video path still uses \`POST /api/media/upload-session\` to create an idempotent Blogger draft without sending the selected video bytes. The member uploads the video in Blogger's editor, then synchronizes the saved post.
6. The legacy \`POST /api/upload\` route remains disabled. No undocumented multipart \`posts.insert\` protocol, private editor endpoint, browser-cookie replay or Cloudflare binary storage is used.
7. \`POST /api/media/draft-sync\` remains available for importing media from an existing owned Blogger draft, published post or scheduled post. It reads the selected post through Blogger API v3, discovers Blogger-hosted media references, verifies them and registers metadata only.
8. The shared orchestrator and `BloggerMediaPicker` are used by profile avatars/covers, post composition, threaded replies, media library, Page branding and Marketplace product photos. A feature may attach only an owned, verified Blogger media asset. Public Blogger media is rejected for private community discussions. A local preview URL or accepted email receipt is never treated as stored media.

## Important limits

- Direct in-app Mail2Blogger ingestion supports JPEG, PNG and GIF images up to 3 MB after normalization (JPEG source files up to 12 MB are optimized in-browser).
- Direct in-app video ingestion is not enabled. Videos use Blogger's native editor.
- The 3 MB delivered-image limit keeps the RFC 822 email below Gmail's documented 5 MB simple-upload example; JPEG source files up to 12 MB are optimized in-browser. Blogger does not publish a Mail2Blogger attachment-size or throughput guarantee.
- Gmail API sending requires the Gmail API to be enabled in the Google Cloud project and the OAuth client to be authorized for \`gmail.send\`. Google OAuth consent and verification requirements apply before broad external use.
- The Mail2Blogger address is a posting secret. The app encrypts it and does not return it to clients, but the member must protect and rotate it if exposed.
- Testagram cannot read Blogger's Post using email draft/publication preference through Blogger API. The member must confirm **Save emails as draft posts**. If Blogger publishes unexpectedly, the app detects the live post but cannot promise it was never public.
- Gmail send success proves only that Gmail accepted the email. A verified Blogger-hosted asset is created only after the unique draft and image URL are found and pass the full verification pipeline.
- A successful media verification proves the URL passed current retrieval checks; it does not prove permanent availability forever or universal playback on every browser.
- Blogger image optimization can change image bytes. Do not use native image ingestion as a ciphertext transport.
- Native video embeds are not direct video files and cannot be decrypted by Testagram's E2EE client.
- Existing Blogger media is legacy plaintext media. Do not attach it to a feature that promises E2EE.
- Cloudflare remains routing/proxy/cache only. D1 stores metadata, ownership and upload state; Blogger remains the media host.

## Acceptance boundary

The code-level acceptance gate requires:
- Gmail OAuth callback verifies the exact signed-in Google identity and the \`gmail.send\` scope.
- Mail2Blogger address and Gmail refresh token are encrypted at rest, never returned in API responses, and can be removed from Testagram.
- Direct image ingestion is bounded, idempotent, signature-checked, connected-blog scoped and sent only to the saved Blogger address.
- A Gmail receipt never marks media verified.
- Exact marker reconciliation rejects ambiguous drafts, detects unexpected immediate publication, and verifies the exact Blogger-hosted image reference before registration.
- Desktop and Android browser acceptance covers avatar upload, post composer and threaded replies, including failure, retry, status polling and verified media attachment.
- Video editor handoff remains clearly labelled and separate from direct image ingestion.

Production acceptance additionally requires an actual Google OAuth consent with the \`gmail.send\` scope, Gmail API enabled for the production Google Cloud project, a real Blogger blog configured to save email posts as drafts, a real local image sent through Testagram, and verification of the resulting Blogger-hosted image in the published Testagram profile/post/reply experience. Do not call production media complete until those live checks pass.

Never use real non-consensual intimate imagery or sexual content involving minors as test fixtures. Use benign test media and Blogger's policy documentation for policy tests.

Encrypted media is a separate, unapproved storage capability. A successful Mail2Blogger image test does not prove encrypted-object storage or encrypted video playback through Blogger.



**Private-message boundary:** Private-message attachments must not use public Blogger media. Direct messages remain text-only until a separately reviewed ciphertext-only delivery protocol exists.


## Six-repository fusion assertions

- Images use Blogger's documented **Post using email (Mail2Blogger)** workflow.
- Videos are uploaded by the creator through Blogger's native editor, then synchronized and verified by Main.
