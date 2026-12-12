# Blogger media storage and publishing contract

**Status:** Blogger-native public media import and idempotent upload-draft preparation are implemented; real authenticated Blogger acceptance is still required. Testagram does not transmit selected file bytes to Blogger API v3.  
**Scope:** Public Testagram posts, public community discussions, profile avatar/cover, Page branding, Marketplace product photos and the registered media library. Private-message attachment encryption and private-community attachments are separate privacy workstreams; neither may be placed in Blogger's public media store.

## 1. Storage authority

Blogger is the canonical binary store for public media uploaded through Blogger's own editor and then imported into Testagram. Testagram does not claim that Blogger API v3 is a general-purpose binary object-storage API. Cloudflare D1 stores metadata and stable references only; it does not store image or video bytes. Testagram does not copy media binaries to Cloudflare R2 or another unapproved storage provider.

Google documents `posts.insert` as accepting a Blogger `Post` resource. Its method reference does not declare a method-specific binary media upload capability. Generated client libraries expose generic `uploadType` / `uploadProtocol` request setters, but those generic setters do not prove that Blogger `posts.insert` accepts arbitrary binary media. Do not construct an assumed multipart upload request or replay private Blogger editor endpoints.

Official references:
- [Blogger posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert)
- [Blogger API discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest)
- [Blogger Help: Add images & videos to your blog](https://support.google.com/blogger/answer/41641)
- [Blogger Help: Use the Blogger mobile app on Android](https://support.google.com/blogger/answer/9484964)
- [Blogger Help: manage images and videos](https://support.google.com/blogger/answer/41641)
- [Blogger Help: updates to image storage and unsupported legacy URLs](https://support.google.com/blogger/answer/13656070)

## 2. Supported upload workflow

1. The member connects a Blogger blog through Testagram's Google authorization flow. The selected blog must be recorded in `connected_blogs` for that signed-in Testagram member.
2. The member selects an image or video in Testagram. The browser file picker creates a local preview only. **Prepare Blogger upload draft** sends bounded metadata (blog ID, filename, MIME type, byte count and an idempotency key) to Testagram; it does not send the file bytes.
3. Testagram verifies ownership of the connected blog, reserves an owner-scoped upload job in D1, and creates a clearly labelled Blogger draft using the documented JSON `posts.insert` operation with `isDraft=true`. The unique marker and idempotency key allow recovery if the API response is lost. Reusing a key with different metadata is rejected.
4. The member opens the exact Testagram-labelled draft in Blogger. The web editor supports **Insert image** and **Insert video**; on Android, the official Blogger app can open a post and add an existing photo. The member saves the draft. Blogger's supported interfaces perform binary ingestion: the web editor supports images and videos, and the official Android app supports adding existing photos to posts. Testagram does not automate private Blogger editor endpoints, replay browser cookies, or call an undocumented multipart upload method.
5. When the member returns to Testagram, the browser checks the owner-scoped upload status. The Worker reconciles uncertain or stale draft creation by the stored post ID or unique marker. A job is not marked verified until the selected Blogger post contains a supported image/video reference that passes provider verification.
6. Testagram calls Blogger API v3 `posts.list` for the connected blog with the documented lowercase status values `draft`, `live`, or `scheduled`, `view=AUTHOR`, `fetchBodies=false`, `orderBy=updated`, and a bounded page size. It returns post IDs/titles and the opaque page token associated with each page; it does not retrieve all post bodies.
7. The member selects the exact draft, published post, or scheduled post to synchronize. Testagram revalidates that the selected post ID appears on the exact Blogger page and status returned by the provider, then fetches only that selected post using the documented `posts.get` operation.
8. Testagram extracts supported Blogger-hosted image URLs, direct video URLs and Blogger-native video-player embeds. It verifies each media reference and registers successful references in D1. It records an idempotent relationship between the exact Blogger post and each verified media asset. A missing reference is marked removed only after all currently discovered media in that post passed verification; temporary failures, stale overlapping syncs or capped/truncated discovery never trigger removal.
9. The composer refreshes the member's Blogger media library. The member selects imported public media and publishes a Testagram post containing the verified Blogger-hosted references. Blogger remains the binary host; Testagram stores metadata and references, not a second copy of the uploaded binary.

The upload-session job is a preparation and reconciliation record, not a binary-upload proxy. The legacy `POST /api/media/upload` route remains disabled (HTTP 410). The browser's local preview must not be treated as uploaded media or published as a verified asset.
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
- Testagram does not impose an additional byte ceiling on local media selection. It validates a non-empty file and supported MIME type, then lets Blogger's current native editor enforce provider limits. Do not hard-code older community-reported sizes as Google's official limits.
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


## 3. Existing Media Studio backend contract (frontend is intentionally unchanged)

`src/media-upload-orchestrator.ts` is the shared upload-session and verification contract. `src/BloggerMediaPicker.tsx` supplies consistent local-file selection, preview, draft-ID guidance and verification UI for profile avatars/covers, post composition, public community discussions, Marketplace product photos, Page logo/cover images and media-library ingestion. Threaded replies keep their threaded interaction pattern but use the shared picker and orchestrator. Private communities reject public Blogger attachments at the Worker boundary. Backend changes must preserve the documented routes, payloads and status semantics. Do not introduce a second upload protocol or silently reinterpret a local preview as an uploaded asset.

| Existing Media Studio action | Backend operation | Required behavior |
|---|---|---|
| Prepare upload draft for a selected local file | `POST /api/media/upload-session` | Authenticate member; check connected-blog ownership; validate metadata, MIME and byte limit; reserve an owner-scoped idempotent job; create a Blogger draft using documented JSON `posts.insert`; return the Blogger draft destination and explicitly report `binaryUploaded:false`. |
| Recover a pending draft after refresh or return from Blogger | `GET /api/media/upload-status` | Scope lookup to the signed-in owner; reconcile uncertain create outcomes by provider post ID or unique marker; never create another draft merely because the browser lost the response. |
| Load Blogger drafts, published posts or scheduled posts | `GET /api/media/blogger-drafts?blogId=...` | Require connected-blog ownership; use Blogger's documented status values; bound response size and page size; return page tokens without fetching every post body. |
| Synchronize the member's selected Blogger post | `POST /api/media/draft-sync` | Recheck exact blog, post ID and requested status with Blogger; discover only supported Blogger-hosted images/videos/embeds; verify references; reconcile media relationships monotonically. |
| Refresh the imported Blogger media library | `GET /api/media` | Return only the signed-in member's registered media and relationships. |
| Attach selected imported media to a post | `POST /api/media/batch` | Accept at most 11 references (10 photos plus one video); verify all provider references before committing metadata; enforce connected-blog ownership; store metadata with `storage_provider='blogger'`; never accept arbitrary external URLs as owned media. |
| Publish the Testagram post | `POST /api/posts` | Accept only already-registered, owner-authorized media references; keep Blogger as binary owner and Testagram as post/social metadata owner. |

### Metadata and file bounds

- The current composer permits JPEG, PNG, GIF, WebP and AVIF photos, up to 10 verified photos, and MP4/WebM/Ogg videos. Testagram does not add a byte cap; Blogger's native upload flow is authoritative for size acceptance.
- The upload-session API accepts the image MIME allowlist above and a maximum of 15 MiB per image.
- Video session metadata accepts MP4, WebM and Ogg, with a maximum of 25 MiB per selected file. This is a draft-preparation metadata bound, not a claim that Testagram transferred those bytes.
- Session request bodies are bounded to 8 KiB; batch metadata requests are bounded to 64 KiB.
- Upload-session idempotency keys are owner-scoped and bound to a fingerprint of blog, media kind, MIME, filename, size and alt text. Reusing a key with different metadata returns a conflict.
- The session endpoint is limited to 15 requests per member per minute; status polling is limited separately. Media-batch verification is limited to 12 requests per member per minute.
- A batch is committed only after every submitted Blogger media reference has passed provider verification. Duplicate references are idempotently upserted by owner, blog and canonical media URL.
- These limits must be kept in sync with the existing composer. A change to the UI's accepted formats, per-file limits or selection count requires a matching backend contract and acceptance-test update. Marketplace and Page branding accept only image assets already registered to the authenticated owner in `media_assets`; raw arbitrary URLs are not an alternate upload path.

### Release acceptance for this page

1. Verify the shared picker in the post/video composer, public community discussion composer, profile avatar/cover editor, Page branding, Marketplace product form and media library. Confirm local preview and draft preparation are never presented as upload success.
2. Test image and video metadata validation against the actual browser-selected file's MIME and byte size.
3. Create one Blogger draft per idempotency key, then simulate a lost response and prove reconciliation finds the original post.
4. Complete the actual binary upload in Blogger's editor, save the draft, return to Testagram and verify status reconciliation.
5. Synchronize a draft, a published post and a scheduled post independently; reject cross-account and cross-blog IDs.
6. Verify imported images, direct videos and Blogger-native video embeds before registering them.
7. Attach a mixed selection of up to 10 photos and one video; reject 12 references and any untrusted host.
8. Publish using only registered media IDs; verify Blogger-hosted media plays in the existing feed.
9. Repeat on Android Chrome and desktop browsers, including offline/online transitions, reloads and browser background/foreground.
10. Keep the binary-upload claim explicit: local preview and Blogger draft preparation are not binary upload. The Blogger editor performs the actual ingestion in this supported flow.
