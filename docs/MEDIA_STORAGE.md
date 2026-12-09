# Blogger media storage contract

## Storage ownership

Blogger is the canonical binary store for Testagram-authored media. Cloudflare D1 stores metadata and stable references only, including ownership mappings, idempotency keys and upload state; Cloudflare R2 is not used as a media origin. The Worker is a bounded authenticated transfer/verification gateway, not a media store.

The target workflow is direct from Testagram:

1. The member chooses a photo or video inside the Testagram composer.
2. Testagram sends the selected binary to its authenticated Worker upload route, `POST /api/media/upload`. The route uses Blogger `posts.insert` with a multipart request and creates an unpublished Blogger media draft.
3. Testagram reads that draft back and verifies the exact unpublished Blogger draft identity. Direct Blogger media URLs are checked for HTTPS origin, MIME type, binary signature and (for video) byte-range streaming. When Blogger returns its native `www.blogger.com/video.g?token=…` player instead of a direct MP4 URL, Testagram validates the exact Blogger host/path/token and stores it as a provider-managed video embed; that iframe path is not represented as a byte-range-verified MP4.
4. Only a verified direct media URL or verified Blogger-native video embed is registered in D1 and made selectable for a Testagram post. A timeout, unverified response or unsupported media reference is never reported as a successful upload.
5. Testagram stores metadata and a stable reference in D1; Blogger remains the binary store. Direct image/video delivery uses Testagram's media routes. Native Blogger videos render in a allowlisted cross-origin Blogger player iframe; they are not passed to an HTML5 `<video src>` element. Cloudflare edge and Cache API storage are disabled for registered image binaries. Direct video bytes remain stored on Blogger and are streamed through the Cloudflare Worker, which forwards browser byte-range requests.

Each Testagram user has a permanent internal media identity linked to their permanent Testagram user ID. A verified email identity is tracked separately from the Blogger storage destination. The media identity can map to one or more Blogger blogs the user has authorized; the destination mapping is recorded server-side and the user never needs to copy a Blogger media URL into Testagram. These are Testagram-managed identities, not automatically-created Google accounts or Blogger blogs.

The multipart ingestion path is implemented and covered by mocked-origin security tests, but its live behavior is not yet proven against a connected Blogger account for both images and videos. Until the dedicated integration probes pass, treat it as experimental and do not claim production upload success. A user must currently have at least one Blogger blog connected through the in-app Google authorization flow because Blogger's upload API requires a target blog. Users without a connected Blogger destination cannot yet upload. Re-registering the same URL for the same owner/blog updates supplied metadata without changing the stable asset ID or erasing fields that were not supplied.

## Testagram composer and media-library behavior

The composer accepts local photo selections and one local video for an in-browser preview. It supports drag-and-drop, validates supported MIME types and size limits, allows individual removal or clearing the selection, and releases temporary object URLs when items are removed or the composer is closed. When the user selects **Upload video to Blogger**, the binary is transferred directly from the composer to the authenticated Testagram Worker and then to the selected connected Blogger blog. The primary **Publish to Testagram** action can also run upload, verification, media attachment and post publication as one sequence. The browser does not navigate to Blogger and the user does not manually copy or paste a media URL. New uploads must originate from the Testagram composer or the Testagram media library.

The upload remains separate from local preview. A selected local file is not treated as uploaded until Blogger accepts the draft, Testagram reads it back, and the media URL passes origin verification. Saving a Blogger draft remains disabled while unregistered local files are selected. Publishing instead starts the upload automatically and only proceeds after the media is verified. Upload idempotency keys are derived from the signed-in Testagram identity, destination blog and file content. The Worker also looks up the server-side content fingerprint, so reselecting the same file after a reload or frontend upgrade can resume a pending job created with an older client key instead of creating a duplicate Blogger draft.

To attach media without leaving Testagram:
1. Connect a Blogger blog through Testagram's in-app Google authorization flow if the account has not already connected one.
2. Select a photo or video in the composer and upload it directly to the connected Blogger destination.
3. Testagram verifies the Blogger-hosted media URL and records it in the user's media library. The asset can then be selected for a post. The preview and playback use Testagram media routes; image responses are `no-store`, and video bytes are streamed without writing a media object to Cloudflare storage.

Every selected file carries a stable client-derived idempotency key. D1 reserves one upload job per Testagram user/key, binds it to a content fingerprint and destination, and records `uploading`, `verifying`, `verified`, `failed` or `unknown` state. A second concurrent request with the same key cannot start a second Blogger draft. A verified retry returns the already-registered asset; a timeout or uncertain Blogger response is retained as `unknown` and must be reconciled rather than blindly re-uploaded. `GET /api/media/upload-status?key=...` lets the signed-in owner recover the result after a lost response. A scheduled reconciliation marks stale in-flight jobs unknown and prunes only old terminal metadata; unknown jobs are retained. These rows contain metadata only, never binary content.

## Direct binary ingestion and verification boundary

Blogger's generated API clients expose multipart upload support on `posts.insert`, and Google's Blogger request reference exposes the upload protocol parameters. Testagram now has an experimental authenticated route, `POST /api/media/upload`, that submits a multipart/related request to the Blogger upload endpoint and creates an unpublished media draft. The route is intentionally strict: it checks connected-blog ownership, request bounds, MIME type and binary signature; reads the resulting draft back; and registers nothing unless either a direct Blogger-hosted media URL passes byte-level origin verification or a Blogger-native video player URL passes the exact host/path/token and draft-ownership checks.

This implementation is not yet a production-proven contract. The isolated manual integration workflow (`.github/workflows/test-blogger-media-ingestion.yml`) must pass separately for an image and a short video on a dedicated non-production blog. The tests must prove Blogger readback, direct media byte-range playback or native video player reachability, and delayed URL/player durability after draft cleanup. The older generic `POST /api/upload` route remains disabled (HTTP 501); it is not the same route as `POST /api/media/upload`. Do not enable or announce successful production uploads until the live probes pass.

Official references: [Blogger posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert) and [Blogger API upload parameters](https://developers.google.com/resources/api-libraries/documentation/blogger/v3/java/latest/com/google/api/services/blogger/Blogger.Posts.Insert.html).

Direct `POST /api/upload` therefore returns HTTP 501 as a disabled legacy route; it is not the Testagram-native `POST /api/media/upload` route described above. Video bytes remain on Blogger and playback is streamed through the Testagram Cloudflare Worker. The dedicated ingestion probe must also confirm delayed durability after the temporary Blogger draft is cleaned up; until that check passes, the multipart route remains experimental and is not a production upload guarantee.



## Supported media today

- **Images:** JPEG, PNG, GIF, WebP and AVIF. The direct Testagram upload route accepts supported images and registers them only after Blogger readback and binary verification. Existing Blogger-hosted image URLs can still be registered for migration/legacy use.
- **Videos:** MP4, WebM and Ogg are accepted by the experimental direct Testagram upload route. Blogger may return either a direct Blogger-hosted video URL (verified by MIME, signature and byte ranges) or its native `www.blogger.com/video.g` player embed (verified as a Blogger-owned draft reference and rendered in an iframe). Direct video bytes remain on Blogger and stream through the Testagram Worker; native player bytes remain entirely Blogger-managed. Do not treat a selected local preview as an uploaded asset.
- **Existing external video embeds:** older Blogger posts containing YouTube/Vimeo embeds may still render in the feed for compatibility, but new Testagram video publishing does not create new external embeds.
- **Audio and arbitrary document uploads:** not supported yet. Testagram does not silently move these files to another storage provider.

## Server-side verification of registered media

`worker/blogger-media.ts` is the single origin-verification boundary used by both the single-item and batch registration routes. It rejects non-HTTPS URLs, host lookalikes, embedded credentials and non-default ports; accepts only the Blogger media host families; rejects redirects; bypasses Cloudflare caching; requests a small byte range; verifies the response MIME type against the selected image/video kind; checks the file signature (JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or Ogg); and compares the origin-reported total size with a caller-supplied size when present. Video registration requires HTTP 206 byte-range support. A URL is not registered merely because its hostname looks like Blogger.

The security regression suite is `npm run test:blogger-media-security`; it runs mocked-origin tests for spoofed domains, redirect attempts, incorrect MIME declarations, mismatched binary signatures, inconsistent file sizes and video range behavior. These tests do not replace a real Blogger-origin integration probe.

## Security and limits

- Media registration requires an authenticated member and ownership of the connected Blogger blog.
- Direct media URLs must use HTTPS on `blogger.googleusercontent.com` or `bp.blogspot.com`. Blogger-native video embeds are separately restricted to HTTPS `www.blogger.com/video.g` URLs with a non-trivial token. Credentials and non-default ports are rejected.
- The registration API accepts only the supported image/video MIME types and bounds URL length, metadata text, dimensions, duration and declared size.
- Image delivery accepts only supported image MIME types, rejects redirects and declared payloads larger than 50 MB, and explicitly disables browser/CDN caching (`no-store`).
- Direct video URLs are restricted to HTTPS Blogger media hosts; the Worker rejects upstream redirects, forwards single byte-range requests, streams the upstream body without buffering it, and does not copy video bytes into a Cloudflare object store. Native Blogger video embeds are never passed to the direct-video proxy.
- Metadata is scoped to the owning Testagram user and connected Blogger blog. `media_upload_jobs` is unique on `(owner_id,idempotency_key)` and references the user's permanent media identity, destination blog and verified asset.
- D1 never stores media bytes. The upload ledger contains request fingerprints, provider draft IDs, state, and references only. Terminal ledger rows are retained for 90 days; uncertain provider outcomes are not automatically deleted.
- The current per-file limits (15 MB images / 25 MB videos) are intentionally conservative for the present Worker transfer path. Increasing them requires measured memory/latency tests and a real Blogger upload probe, not just raising a frontend limit.

## Production verification — 6 December 2026

- The API Worker deployment passed D1 schema/table checks, including the `media_url`, `mime_type`, `duration_seconds` and `storage_provider` column check, then deployed and passed Worker health, OAuth and API smoke tests: [Worker deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176401).
- The frontend build and GitHub Pages deployment passed, followed by DNS and HTTPS verification for the configured site hosts: [Pages deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176436).
- These checks prove the runtime and schema are deployed; they do not replace a real connected-Blogger test of video playback and range requests. Registered image bytes are deliberately excluded from Cloudflare edge cache; the Worker is a streaming transport, not a media origin.

## Remaining work

- Add a safe, documented audio/document workflow only if Blogger provides a supported native storage path for those formats.
- Complete the isolated image and video ingestion probes against a dedicated non-production Blogger blog; confirm readback, delayed URL durability, 200/206/416 range handling and no upstream redirect leakage.
- Exercise timeout/retry recovery with the D1 idempotency ledger and confirm that temporary unpublished media drafts do not create confusing duplicate records in Blogger.
- Measure Blogger project/user quota behavior, upload latency and per-user fairness before increasing throughput or declaring a millions-of-users capacity target.
- Verify that each final Testagram post contains its uploaded media and that the original binary remains Blogger-owned after the final post is published.
- Populate video duration and image dimensions automatically where browser metadata is available; these fields remain optional.
