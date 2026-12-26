# Unified Testagram media-upload pipeline

**Status:** Integration contract for the Testagram media surfaces. This document does not claim that every media class has an automatic Blogger upload API. It defines the supported destination for each use case and the evidence required before an asset can be used.

## Non-negotiable ownership rules

1. Every creator's public Blogger media belongs to that creator's own connected Blogger account and selected blog. Never upload public creator media to a central Testagram Blogger account.
2. Blogger is the canonical binary host for public photos and Blogger-native videos that are published as Blogger content. D1 stores owner, blog, provider post, asset URL, MIME, size, fingerprint and lifecycle metadata only.
3. A local preview, file selection, upload-session receipt, Gmail delivery receipt, Blogger draft ID, or successful metadata registration is not proof that media bytes were accepted and stored by Blogger.
4. An asset is attachable only after the Worker has reconciled the exact Blogger post, checked the connected blog and owner, discovered one unambiguous Blogger-hosted reference, and verified the remote media response or native Blogger player reference.
5. Public Blogger URLs must never be used as private-message or private-community media delivery. Do not weaken privacy by treating a public Blogger URL as a private attachment.
6. Do not use undocumented Blogger editor endpoints, browser cookies, guessed multipart endpoints or generic generated-client upload setters as a substitute for a documented Blogger capability.
7. Do not silently fall back to B2/R2 or Testagram object storage for public Blogger content. Native Testagram storage is a separate product pipeline with its own authorization and durability contract.

## Destination matrix

| Surface / intent | Destination | Current supported route |
|---|---|---|
| Public post photos | Creator's Blogger blog | Mail2Blogger image attachment, then draft reconciliation and byte verification |
| Public post video | Creator's Blogger blog | Blogger editor's native Insert video workflow, then exact draft sync and native player verification; editor handoff is not automatic binary upload |
| Profile avatar and cover | Creator's Blogger blog | Shared Blogger image picker; profile changes remain pending until saved |
| Threaded public reply attachments | Creator's Blogger blog | Shared picker; only verified Blogger assets may be attached |
| Public Page logo and cover | Page owner's connected Blogger blog | Shared picker and owner-bound asset verification |
| Marketplace product photos | Seller's connected Blogger blog | Shared picker; public product media must be Blogger-hosted and verified |
| Media library | Creator's connected Blogger blog | Verified Blogger references only; no arbitrary URL registration |
| Public community media | Creator's Blogger blog | Public Blogger media only where the community policy permits it |
| Private community media | No public Blogger destination | Block until a private, authorization-checked storage path is implemented |
| Direct-message attachments | Private Testagram media service only | Must use encrypted/private storage and recipient authorization; never Blogger public media |
| Identity evidence | Dedicated private identity-evidence storage | Backend-authorized, private B2 identity-evidence lifecycle; never general media, Blogger, R2 or CDN |
| Federated public imports | Importing member's own Blogger blog | Explicit redistribution-rights confirmation; supported images via Mail2Blogger; videos remain awaiting Blogger-native editor workflow |
| YouTube video upload/playback | No Testagram YouTube destination | Uploads, embeds and playback fallbacks are disabled; optional external metadata is read-only and never becomes a Testagram-authored video asset |
| Audio and arbitrary documents | No supported Blogger media route | Reject or retain as unsupported; do not invent a public storage destination |

## Shared public Blogger pipeline

All public Blogger-media UI must use `src/BloggerMediaPicker.tsx` and `src/media-upload-orchestrator.ts`. A feature must not implement its own upload endpoint, provider URL parser, idempotency key, retry loop or media ownership check.

### Image path

1. Authenticate the Testagram member and select a blog they can author to.
2. Validate the local file's declared MIME and actual signature; apply the documented Testagram image limits and safe image optimization.
3. Create a stable idempotency key scoped to the member, blog and file metadata; the Worker independently fingerprints actual bytes.
4. Send the image to the authenticated Worker. The Worker checks the connected blog, same verified Google identity, Gmail send grant, encrypted Mail2Blogger address and draft-mode confirmation.
5. Send the RFC 822 message through Gmail's documented send/upload operation to the member's own Blogger email-to-post address.
6. Reconcile the unique marker against the exact connected blog. An ambiguous send outcome remains unknown and is reconciled before retry; never blindly resend.
7. Fetch the exact Blogger post, verify the marker and media URL, check Blogger host, MIME and file signature, then register the owner/blog-scoped asset.
8. Only a verified asset can be selected by the caller or used in a published post.

Blogger may optimize or compress images. Verification therefore proves the resulting Blogger-hosted asset and ownership, not byte-for-byte equality with the local source.

### Video path

The public Blogger API v3 discovery document and `posts.insert` reference do not declare method-level media upload support. Blogger Help documents uploading a local video through Blogger's editor. Therefore:

1. Testagram may create an idempotent, marked Blogger draft.
2. The UI must clearly state that no video bytes have been transferred by Testagram.
3. The creator uploads the original file using Blogger's documented native editor.
4. Testagram synchronizes the exact draft and verifies the native player/reference and connected-blog ownership.
5. The asset is attachable only after that verification.

Do not change `binaryUploaded:false`, `awaiting_blogger_editor_upload`, or the HTTP 501 probe gate into a success state without a supported, method-level Google capability and isolated live acceptance evidence. Do not email videos through Mail2Blogger or send binary to Blogger API v3 using an assumed upload protocol.

### Combined publishing

When a newly uploaded media draft is the source for a post, the publishing Worker must resolve the verified source-media asset and patch/publish that same Blogger post. It must not create a second caption-only post. Existing Blogger library assets can be referenced in a new post only after owner/blog checks. Idempotency and reconciliation must preserve the exact Blogger post ID.

## Cloudflare resource budget

The production resource and retention boundaries are defined in [Cloudflare resource budget and media ownership](./cloudflare-resource-budget.md). Public creator media remains Blogger-hosted; Cloudflare stores metadata and short-lived response cache only. Do not add a public-media R2/KV/Queue fallback.

## Private and native Testagram media

The Backend and Data Centre B2/R2 media lifecycle is a distinct Testagram-native storage system. Its native upload intents, owner/visibility checks, streaming SHA-256, replica verification, authorization and deletion semantics must remain intact. It is not a fallback for creator-owned Blogger public content.

- Direct-message attachments require private recipient-scoped authorization and encryption.
- Identity evidence uses its dedicated private evidence lifecycle and must not enter general media.
- Private communities must reject public Blogger assets until a genuinely private storage and delivery path is ready.
- Backend product records remain authoritative for native media ownership and visibility. The Data Centre is the private provider adapter/lifecycle executor; its operational ledger does not grant product access.
- B2/R2 replication is not a backup and must not be described as such.

## Cross-surface acceptance

A media feature is not complete merely because it can select an image. Test every applicable stage:

1. Select local media and validate actual bytes, MIME, size and content class.
2. Authenticate the correct Testagram user and bind the selected destination to that user's own provider account.
3. Transfer the actual bytes using the approved route, with observable progress and cancellation/retry semantics.
4. Persist a durable idempotent upload intent before external side effects.
5. Reconcile ambiguous responses without duplicate sends or duplicate posts.
6. Verify provider-side acceptance, final URL/player, ownership, MIME, signature and expected media class.
7. Register metadata only after verification; keep media bytes out of D1 and application logs.
8. Attach the verified asset to the correct product object (post, profile, reply, Page, listing, etc.) with visibility checks.
9. Render from the canonical provider with correct image/video handling, responsive dimensions, loading, failure and recovery states.
10. Verify deletion, replacement, revocation and stale-reference handling for that surface.
11. Run production checks against a dedicated non-production Blogger blog and the correct creator Google account before production rollout.

## Current blockers that must remain visible

- New Blogger video binary upload is not automated through the documented Blogger API. Native editor upload and subsequent synchronization are currently required.
- Real Blogger native-player playback, seeking and recovery require live acceptance tests; a successful iframe HTML response is not proof of decoded playback.
- Private-message media upload must be implemented only against the Backend's private media contract; public Blogger media is prohibited.
- Audio and arbitrary document upload remain unsupported until a documented, policy-compliant destination is selected.
- Production Worker deployment and media-origin monitoring must pass before a source-code change is called live.

## Source contracts

- [Blogger Help: Add images and videos](https://support.google.com/blogger/answer/41641)
- [Blogger API v3: Posts insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert)
- [Blogger API v3 discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest)
- [Blogger API v3: Posts patch](https://developers.google.com/blogger/docs/3.0/reference/posts/patch)
- [Gmail API: Uploading and sending messages](https://developers.google.com/workspace/gmail/api/guides/uploads)
- [Backend native media lifecycle](https://github.com/Trendyzima/Testagram-backend-/blob/main/docs/architecture/native-media-lifecycle.md)
- [Data Centre media storage architecture](https://github.com/Trendyzima/Testagram-data-centre-/blob/main/docs/platform/media-storage-architecture.md)
