# Blogger media storage and publishing contract

**Status:** Blogger-native public media import and idempotent upload-draft preparation are implemented; real authenticated Blogger acceptance is still required. Testagram does not transmit selected file bytes to Blogger API v3.  
**Scope:** Public Testagram posts and media references. Private-message attachment encryption is a separate workstream.

## 1. Storage authority

Blogger is the canonical binary store for public media uploaded through Blogger's own editor and then imported into Testagram. Testagram does not claim that Blogger API v3 is a general-purpose binary object-storage API. Cloudflare D1 stores metadata and stable references only; it does not store image or video bytes. Testagram does not copy media binaries to Cloudflare R2 or another unapproved storage provider.

Google documents `posts.insert` as accepting a Blogger `Post` resource. Its method reference does not declare a method-specific binary media upload capability. Generated client libraries expose generic `uploadType` / `uploadProtocol` request setters, but those generic setters do not prove that Blogger `posts.insert` accepts arbitrary binary media. Do not construct an assumed multipart upload request or replay private Blogger editor endpoints.

Official references:
- [Blogger posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert)
- [Blogger API discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest)
- [Blogger Help: Add images & videos to your blog](https://support.google.com/blogger/answer/41641)
- [Blogger Help: manage images and videos](https://support.google.com/blogger/answer/41641)
- [Blogger Help: updates to image storage and unsupported legacy URLs](https://support.google.com/blogger/answer/13656070)

## 2. Supported upload workflow

1. The member connects a Blogger blog through Testagram's Google authorization flow. The selected blog must be recorded in `connected_blogs` for that signed-in Testagram member.
2. The member selects an image or video in Testagram. The browser file picker creates a local preview only. **Prepare Blogger upload draft** sends bounded metadata (blog ID, filename, MIME type, byte count and an idempotency key) to Testagram; it does not send the file bytes.
3. Testagram verifies ownership of the connected blog, reserves an owner-scoped upload job in D1, and creates a clearly labelled Blogger draft using the documented JSON `posts.insert` operation with `isDraft=true`. The unique marker and idempotency key allow recovery if the API response is lost. Reusing a key with different metadata is rejected.
4. The member opens the connected blog in Blogger, finds the Testagram-labelled draft, uses Blogger's own **Insert image** or **Insert video** editor control to upload the actual file, and saves the draft. Blogger's editor is the only binary-ingestion surface in this workflow. Testagram does not automate private Blogger editor endpoints, replay browser cookies, or call an undocumented multipart upload method.
5. When the member returns to Testagram, the browser checks the owner-scoped upload status. The Worker reconciles uncertain or stale draft creation by the stored post ID or unique marker. A job is not marked verified until the selected Blogger post contains a supported image/video reference that passes provider verification.
6. Testagram calls Blogger API v3 `posts.list` for the connected blog with the documented lowercase status values `draft`, `live`, or `scheduled`, `view=AUTHOR`, `fetchBodies=false`, `orderBy=updated`, and a bounded page size. It returns post IDs/titles and the opaque page token associated with each page; it does not retrieve all post bodies.
7. The member selects the exact draft, published post, or scheduled post to synchronize. Testagram revalidates that the selected post ID appears on the exact Blogger page and status returned by the provider, then fetches only that selected post using the documented `posts.get` operation.
8. Testagram extracts supported Blogger-hosted image URLs, direct video URLs and Blogger-native video-player embeds. It verifies each media reference and registers successful references in D1. It records an idempotent relationship between the exact Blogger post and each verified media asset. A missing reference is marked removed only after all currently discovered media in that post passed verification; temporary failures, stale overlapping syncs or capped/truncated discovery never trigger removal.
9. The composer refreshes the member's Blogger media library. The member selects imported public media and publishes a Testagram post containing the verified Blogger-hosted references. Blogger remains the binary host; Testagram stores metadata and references, not a second copy of the uploaded binary.

The upload-session job is a preparation and reconciliation record, not a binary-upload proxy. The legacy `POST /api/media/upload` route remains disabled (HTTP 410). The browser's local preview must not be treated as uploaded media or published as a verified asset.
## Google Blogger publishing and media quality requirements

The Testagram composer and media library must follow the documented Blogger product behavior:

- Use Blogger's own editor **Insert image** and **Insert video** controls for device-file ingestion. Do not automate private editor endpoints, scrape authenticated browser cookies, or infer a binary upload API from generic Google client-library upload setters.
- Keep the connected blog identity explicit. Only offer drafts and media belonging to the authenticated member's connected blog; revalidate the selected post on the exact paginated Blogger response before synchronizing it.
- Make the handoff obvious and recoverable: explain that local previews are not uploads, link directly to the connected blog's drafts, provide the official Blogger image manager, and provide the Blogger dashboard entry point for video management.
- Preserve Blogger's image optimization behavior. Do not promise original-byte retention or use Testagram's local preview caps as Blogger upload limits.
- Respect Blogger's published copyright and content policy. Members must own media or have permission to publish it; Testagram must not imply that a URL being reachable grants reuse rights.
- Treat Blogger-native video embeds as provider-owned players. Do not rewrite them as MP4 files, proxy them as byte ranges, inject external captions into their iframe, or claim native-player controls are controlled by Testagram.
- For direct video references, verify actual content type/signature and byte-range behavior before exposing the seekable streaming path. Preserve the origin's range semantics and avoid caching registered media binaries at the edge.
- Provide clear management paths: images through Blogger Media Manager; videos through Blogger Settings → Manage blog → Videos from your blog. Blogger owner/author permissions remain authoritative.

Official Google guidance: [Add images & videos to your blog](https://support.google.com/blogger/answer/41641), [Blogger posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), and [Blogger API: Using the API](https://developers.google.com/blogger/docs/3.0/using).

## 3. Blogger media behavior and management

- **Images:** Blogger says uploaded images may be compressed and optimized for web delivery; it does not currently offer storage of large images in original quality. Do not promise byte-for-byte original image retention. Image management is available through the [Blogger Media Manager](https://www.blogger.com/mediamanager). Google says new images served from `blogger.googleusercontent.com` have non-expiring URLs and are included in Takeout. This is an image-specific statement; do not infer the same durability guarantee for Blogger video URLs. Google also provides a dashboard for unsupported legacy image URLs that may need manual replacement in the Blogger editor.
- **Videos:** Blogger's editor supports uploading a video from a computer or selecting one from YouTube. Blogger documents video management under Settings → Manage blog → Videos from your blog. A blog owner can view/download/delete all videos uploaded to that blog; a blog author can manage videos they personally uploaded. These permissions remain controlled by Blogger.
- **Native video player:** Blogger may put a `www.blogger.com/video.g?token=…` iframe in the saved post. Testagram validates the exact HTTPS Blogger host, path and token shape, and renders that media as a Blogger-hosted iframe. It is not an MP4 URL and must not be sent through the byte-range video proxy or represented as byte-range verified.
- **Direct Blogger media:** supported direct image/video URLs are restricted to HTTPS Blogger media host families, verified against origin MIME/signature and retrieval behavior; direct videos require byte-range support for the streaming path. For direct video URLs, the Cloudflare Worker validates and forwards browser byte-range requests without redirecting playback to Blogger. Registered media delivery uses `no-store` response headers and disables Cloudflare edge/Cache API storage for registered media binaries; Cloudflare edge and Cache API storage are disabled for these binaries. The Worker is a bounded delivery gateway, not a media origin.
- **Manual URL registration:** the media-library form can register an existing Blogger-hosted URL after server verification. It does not upload a local file. For new uploads, use Blogger's editor and the draft-sync flow.

## 4. Implemented Testagram routes

- `POST /api/media/upload-session`: requires a signed-in member, an owned connected blog, supported image/video metadata and a per-file idempotency key. Creates a JSON-only Blogger draft and D1 reconciliation job; the request contains no file bytes.
- `GET /api/media/upload-status?key=…`: owner-scoped status and recovery. Reconciles uncertain or stale draft creation by post ID or unique marker, and returns `verified` only after a Blogger-hosted image/video reference passes verification.
- `POST /api/media/upload`: intentionally disabled (HTTP 410). It must not be treated as the native-editor upload-session route.
- `GET /api/media/blogger-drafts?blogId=…&status=draft|live[&pageToken=…]`: requires a signed-in member and verifies the blog is connected to that member. Lists draft or published-post metadata only, with bounded page-token input. Drafts remain the default for existing clients.
- `POST /api/media/draft-sync`: requires the signed-in member, connected blog and a post ID present in the exact Blogger post page for the requested `status` (`draft` or `live`). Fetches only the selected post, discovers media references, verifies supported media, registers successful image/video references, and upserts post-to-media relationships in `blogger_media_sources`. Response explicitly reports sync completeness, linked media count, removed source-link count, `binaryTransfer:"native-editor"` and `binaryCopied:false`.
- `GET /api/media?blogId=…`: returns the signed-in member's registered media metadata for the selected blog.
- `POST /api/media/batch`: revalidates supported Blogger-hosted media references before associating them with a public Testagram post.
- `POST /api/media/upload`: intentionally disabled (HTTP 410). It must not send plaintext media bytes to an undocumented Blogger API endpoint.
- Legacy `POST /api/upload`: disabled (HTTP 501).

## 5. Verification boundary

A successful draft synchronization proves only that:
- the member is authenticated;
- the selected blog is connected to that member;
- the selected post is listed as a draft on the verified page;
- the discovered media references passed the implemented technical checks; and
- the references were registered in D1.

It does **not** prove that Google guarantees long-term media durability, that a video plays on every browser, or that content has been approved for policy, consent, age, copyright or legal compliance. It is not a visual content classifier. Testagram does not crawl every Blogger account or bulk-delete Blogger-hosted media.

## 6. Security and limits

- Media registration requires an authenticated member and ownership/access to the connected Blogger blog.
- Direct media URLs must use HTTPS on `blogger.googleusercontent.com` or `bp.blogspot.com`; Blogger-native video embeds are separately restricted to HTTPS `www.blogger.com/video.g` URLs with a non-trivial token. Credentials, lookalike hosts, redirects and non-default ports are rejected.
- The server validates actual origin responses, supported MIME types, binary signatures and byte-range behavior where applicable. A Blogger-looking hostname alone is insufficient.
- D1 stores ownership, blog association, URL, filename, MIME type, byte count, dimensions/duration where available, and timestamps only. No binary data is stored in D1.
- Current Testagram local-preview constraints (15 MB per image / 25 MB per video) are UI preview constraints, not Blogger upload limits. Do not represent them as Google's limits.
- Audio and arbitrary document uploads are not supported yet by this Blogger media flow.

## 7. Regression coverage and live acceptance

The repository includes tests for URL allowlisting, media signature and byte-range verification, Blogger-native video discovery, authenticated connected-blog draft/live discovery, exact-page post revalidation, media registration, idempotent post-to-media source relationships, safe removal reconciliation, composer import/selection, and the disabled direct binary upload route.

A real authenticated acceptance test is still required on a dedicated non-production Blogger blog:
1. Upload an image and a short video using Blogger's native editor.
2. Save each as a draft.
3. Load/paginate drafts in Testagram and synchronize the exact draft.
4. Confirm the expected image/video references are registered.
5. Publish a Testagram post using those references.
6. Verify image rendering and direct/native video playback on desktop and Android.
7. Confirm media URL/player reachability after a delay; recheck it again after the initial import and confirm role-specific Blogger permissions.

Until this live test passes, do not claim end-to-end media publishing has been production-verified.
