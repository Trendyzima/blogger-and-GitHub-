# Blogger media storage contract

## Storage ownership

Blogger is the canonical binary store for Testagram-authored media. Cloudflare D1 stores metadata and stable references only; Cloudflare R2 is not used as a media origin. The Cloudflare Worker forwards video byte-range requests to Blogger without storing binary payloads, while Cloudflare edge and Cache API storage are disabled for registered image binaries.

The supported workflow keeps the member in one Testagram composition journey, with Blogger's native editor as the required binary-upload step:

1. The member selects local photos or one video in the Testagram composer. These files are local previews only.
2. Testagram creates a private Blogger draft and opens that draft in Blogger's official editor. The member selects the same local file(s) in Blogger and saves the draft. The browser does not transfer the file to the Worker, and the UI does not claim otherwise.
3. The member returns to Testagram and chooses **Sync saved media**. The Worker fetches the draft using the connected member's OAuth credentials, discovers Blogger-hosted image URLs and native Blogger video-player embeds, and verifies image origins and binary signatures.
4. Verified images are registered automatically in D1 against the authenticated Testagram owner and connected blog. Native video-player embed references are attached to the Testagram draft; direct video-file URLs are still checked through the normal media verification route when published. No URL copying is required.
5. The member publishes the composed Testagram post. Blogger remains the canonical post and binary store. D1 stores metadata and stable references only. Image previews are streamed from Blogger through the Testagram image route with `Cache-Control: no-store`; video bytes remain stored on Blogger and are streamed through the Cloudflare Worker when a direct media URL is available.

## Testagram composer and media-library behavior

The composer accepts up to 10 local photos (15 MB each, 50 MB total) or one local video (100 MB) for an in-browser preview. It supports drag-and-drop, validates MIME types and byte limits, allows individual removal or clearing the selection, and releases temporary object URLs when files are removed. Local files never count as uploaded media.

For a selected local file, the composer prepares a private Blogger draft and opens the official Blogger editor. The member uploads the file there, saves the draft, and returns to Testagram to synchronize it. The sync route discovers Blogger-hosted image references, verifies each image's actual response MIME and file signature, and registers successful images in the member's Testagram media library. It also discovers Blogger's native video-player iframe so video posts can be published and rendered in Testagram without pasting a media URL. The handoff record is retained in browser storage so it can be reopened or synchronized after an app/tab reload.

Existing registered media remains selectable directly from the Testagram media library. A post can contain text, images, or a video without requiring a non-empty text body. Publishing remains blocked while local-only previews are selected or while an upload handoff has not produced verified Blogger media.

**Important limitation:** this is a one-flow Testagram composition experience, but not a direct binary transfer. The member must still use Blogger's native editor to upload the bytes because Blogger API v3 does not document a supported public binary-upload endpoint. Testagram automates draft creation, media discovery, verification, library registration and final publishing; it does not claim the local file was uploaded by the Testagram Worker.

## Why binary upload is not performed by the Worker

The public Blogger API v3 `posts.insert` reference documents a Blogger Post resource, not a supported binary media-upload contract. Generated client libraries expose generic upload-protocol setters inherited from their base request class; that is a candidate worth probing, not proof that Blogger accepts binary media for this method. The repository includes an isolated manual-only workflow (`.github/workflows/test-blogger-media-ingestion.yml`) that probes image and video independently on a dedicated non-production blog. Direct `POST /api/upload` therefore returns HTTP 501 until both probes pass and delayed durability, post-cleanup retention, browser rendering and byte-range playback are verified. Testagram does not invent or depend on undocumented endpoints.

Official API definition: [Blogger API v3 discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest).

## Supported media today

- **Images:** JPEG, PNG, GIF, WebP and AVIF. Upload in Blogger Media Manager, then register the Blogger-hosted URL. D1 stores metadata; the image bytes remain on Blogger.
- **Videos:** MP4, WebM and Ogg media can be uploaded using Blogger's native editor. Testagram discovers and retains Blogger's native video-player embed when syncing a saved draft. Direct Blogger-hosted video-file URLs can also be registered after MIME/signature and byte-range verification. Native player embeds are rendered from the exact HTTPS `www.blogger.com/video.g?token=…` origin; arbitrary iframe URLs are rejected.
- **Existing external video embeds:** older Blogger posts containing YouTube/Vimeo embeds may still render in the feed for compatibility, but new Testagram video publishing does not create new external embeds.
- **Audio and arbitrary document uploads:** not supported yet. Testagram does not silently move these files to another storage provider.

## Server-side verification of registered media

`worker/blogger-media.ts` is the single origin-verification boundary used by both the single-item and batch registration routes. It rejects non-HTTPS URLs, host lookalikes, embedded credentials and non-default ports; accepts only the Blogger media host families; rejects redirects; bypasses Cloudflare caching; requests a small byte range; verifies the response MIME type against the selected image/video kind; checks the file signature (JPEG, PNG, GIF, WebP, AVIF, MP4, WebM or Ogg); and compares the origin-reported total size with a caller-supplied size when present. Video registration requires HTTP 206 byte-range support. A URL is not registered merely because its hostname looks like Blogger.

The security regression suite is `npm run test:blogger-media-security`; it runs mocked-origin tests for spoofed domains, redirect attempts, incorrect MIME declarations, mismatched binary signatures, inconsistent file sizes and video range behavior. These tests do not replace a real Blogger-origin integration probe.

## Security and limits

- Media registration requires an authenticated member and ownership of the connected Blogger blog.
- Only HTTPS URLs on `blogger.googleusercontent.com` or `bp.blogspot.com` media hosts are accepted. Credentials and non-default ports are rejected.
- The registration API accepts only the supported image/video MIME types and bounds URL length, metadata text, dimensions, duration and declared size.
- Image delivery accepts only supported image MIME types, rejects redirects and declared payloads larger than 50 MB, and explicitly disables browser/CDN caching (`no-store`).
- Video URLs are restricted to HTTPS Blogger media hosts; the Worker rejects upstream redirects, forwards single byte-range requests, streams the upstream body without buffering it, and does not copy video bytes into a Cloudflare object store.
- Metadata is scoped to the owning Testagram user and connected Blogger blog.

## Production verification — 6 December 2026

- The API Worker deployment passed D1 schema/table checks, including the `media_url`, `mime_type`, `duration_seconds` and `storage_provider` column check, then deployed and passed Worker health, OAuth and API smoke tests: [Worker deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176401).
- The frontend build and GitHub Pages deployment passed, followed by DNS and HTTPS verification for the configured site hosts: [Pages deployment run](https://github.com/Trendyzima/blogger-and-GitHub-/actions/runs/47655176436).
- These checks prove the runtime and schema are deployed; they do not replace a real connected-Blogger test of video playback and range requests. Registered image bytes are deliberately excluded from Cloudflare edge cache; the Worker is a streaming transport, not a media origin.

## Remaining work

- Add a safe, documented audio/document workflow only if Blogger provides a supported native storage path for those formats.
- Verify real Blogger-hosted video URLs and range playback across browsers using a connected test blog; confirm 200/206/416 handling and that no response exposes a Blogger Location header.
- Run the dedicated manual ingestion probe against a non-production Blogger blog. Until both image and video probes pass, keep direct Worker binary upload disabled.
- Verify native Blogger video-player embeds in a real published post and test playback on Android browsers.
- Populate video duration and image dimensions automatically where browser metadata is available; these fields remain optional.
