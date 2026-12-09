# Blogger media storage contract

## Storage ownership

Blogger is the canonical binary store for Testagram-authored media. Cloudflare D1 stores metadata and stable references only; Cloudflare R2 is not used as a media origin.

The supported workflow is intentionally explicit:

1. Upload images with Blogger Media Manager.
2. Upload videos with Blogger's native post editor.
3. Register the HTTPS Blogger-hosted URL in Testagram. The registration is tied to a Blogger blog connected to and owned by the signed-in member.
4. Testagram stores the URL, filename, MIME type, optional byte count, alt text, dimensions, optional duration, owner/blog identifiers and `storage_provider='blogger'` in D1. Re-registering the same URL for the same owner/blog updates supplied metadata without changing the stable asset ID or erasing fields that were not supplied.
5. Image previews are streamed from Blogger through the Testagram image route with `Cache-Control: no-store`; Cloudflare edge and Cache API storage are disabled for registered image binaries. Video bytes remain stored on Blogger but are streamed through the Cloudflare Worker, which forwards browser byte-range requests and never sends the viewer to a Blogger page or media URL.

## Testagram composer and media-library behavior

The composer accepts local photo selections and one local video for an in-browser preview. It supports drag-and-drop, validates supported MIME types and size limits, allows individual removal or clearing the selection, and releases temporary object URLs when items are removed or the composer is closed. These local files are not transferred to the Worker and are not attached to a Blogger post. Blogger publish and draft actions remain disabled while unregistered local files are selected.

To attach media without leaving Testagram:
1. Upload the original image or video using Blogger's supported native media tools.
2. In Testagram's Photos & media page, register its HTTPS Blogger-hosted URL against a connected blog you own. Supply the correct media format and alt text/caption; image dimensions are captured from the preview where available.
3. Open the composer and choose the registered asset from the visual media-library picker. The preview and playback use Testagram media routes; image responses are `no-store`, and video bytes are streamed without writing a media object to Cloudflare storage.

This separates local preview from a completed upload and prevents a post from being published with missing local-only media.

## Why binary upload is not performed by the Worker

The public Blogger API v3 `posts.insert` reference documents a Blogger Post resource, not a supported binary media-upload contract. Generated client libraries expose generic upload-protocol setters inherited from their base request class; that is a candidate worth probing, not proof that Blogger accepts binary media for this method. The repository includes an isolated manual-only workflow (`.github/workflows/test-blogger-media-ingestion.yml`) that probes image and video independently on a dedicated non-production blog. Direct `POST /api/upload` therefore returns HTTP 501 until both probes pass and delayed durability, post-cleanup retention, browser rendering and byte-range playback are verified. Testagram does not invent or depend on undocumented endpoints.

Official API definition: [Blogger API v3 discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest).

## Supported media today

- **Images:** JPEG, PNG, GIF, WebP and AVIF. Upload in Blogger Media Manager, then register the Blogger-hosted URL. D1 stores metadata; the image bytes remain on Blogger.
- **Videos:** MP4, WebM and Ogg metadata can be registered for Blogger-hosted URLs. Upload in Blogger's native post editor first. New Testagram video posts require a Blogger-hosted video URL; the composer registers its metadata and the media library can preview it. Video bytes remain on Blogger and playback is streamed through the Testagram Cloudflare Worker with HTTP byte-range support.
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
- Populate video duration and image dimensions automatically where browser metadata is available; these fields remain optional.
