# Testagram media storage and delivery

**Status:** Blogger remains the canonical binary host for public images and videos uploaded through each member’s own Blogger editor. Blogger is the canonical binary host for all Testagram-authored public images and videos. Main owns one verified media lifecycle. Live Blogger and Android acceptance is tracked separately from source/CI checks.

## Canonical ownership

Each member uploads through their own connected, writable Blogger blog. Testagram never stores creator media bytes in a shared Blogger account, Cloudflare R2, Backblaze B2, the CDN compatibility repository, or YouTube. Cloudflare D1 stores ownership, upload state, provider IDs, metadata and stable references only. Cloudflare D1 stores owner/blog/post IDs, MIME type, dimensions, lifecycle state, hashes and verified Blogger URLs only. It never stores media bytes. It never stores media bytes.

Cloudflare currently provides the product application's control plane and metadata/API delivery. The Cloudflare Worker is a control-plane and metadata service; it validates Blogger media origins and issues bounded redirects, but never stores or relays video bytes. This media-storage boundary does not make Cloudflare the federation core: the current Worker/D1 federation adapter is transitional, and the target federation runtime plus durable remote-activity store must operate independently of Cloudflare. The Cloudflare Worker validates Blogger media origins and issues bounded redirects, but never stores or relays video bytes. It does not deliver media bytes; Blogger delivers all media binaries directly. It is the sole runtime authority for authentication, connected-blog ownership, upload preparation, verification, attachment, feed discovery and revocation. Flutter and web consume the same Main API contract. API owns schemas/SDKs; Actions Rank owns cross-repository CI; Federation owns protocol primitives; CDN owns compatibility fixtures only.

## Shared publishing and media routes

- POST `/api/media/upload` — bounded image ingestion through the member's own Mail2Blogger route.
- POST `/api/media/upload-session` — create or reconcile the member-owned Blogger editor draft for native video.
- POST `/api/media/draft-sync` — verify and synchronize the exact Blogger draft after editor upload.
- GET `/api/media/upload-status` — retrieve owner-scoped upload lifecycle state.

The shared owner-scoped media orchestrator serves profile avatars and covers, post composition, threaded replies, Marketplace product photos, Pages branding and public Community discussions. Every surface selects only verified media IDs belonging to the authenticated member's connected Blogger blog.

Public Blogger URLs are never used as private-message delivery. Blogger-hosted media is public-origin and is rejected for private messages, private communities and followers-only posts.

Video ingestion remains through Blogger's editor. The member completes the binary upload in Blogger's native editor; Main synchronizes and verifies the exact owner-scoped post and native player before attaching the asset.

## Images: Mail2Blogger

- The member's Gmail grant and their own Blogger Mail2Blogger address are used.
- The browser sends bounded image data to Main; Main constructs the documented MIME email and uses Gmail's \`users.messages.send\` media-upload endpoint.
- A successful Gmail response is only a transport receipt. Main must find the uniquely marked Blogger draft, verify the exact hosted image URL and register the asset before it can be published.
- Blogger may optimize uploaded images. Testagram treats the verified Blogger-hosted result as canonical, not the browser's local preview or an unverified original URL.
- The REST Blogger \`posts.insert\` method is a JSON post operation, not an undocumented raw-image/video upload endpoint.

## Videos: Blogger native editor

Blogger API v3 does not document a supported binary video-upload operation through \`posts.insert\`. Testagram therefore uses Blogger's documented editor flow:

1. Main validates the authenticated creator, Google identity, connected writable blog, file metadata and idempotency key.
2. Main creates a metadata-only Blogger draft and returns the exact post ID, marker and Blogger editor URL. \`binaryUploaded:false\` is intentional.
3. The creator opens that exact draft and uses Blogger's native Insert video control to upload the original video.
4. Main synchronizes the same post ID, verifies its owner/blog/marker, discovers the actual Blogger player or direct Blogger CDN media and registers one media asset.
5. The verified asset is selected in the composer. Publishing updates the same Blogger draft with the final caption and media; it must not create a duplicate caption-only post.

The legacy POST `/api/youtube/uploads`, PUT `/api/youtube/uploads/{uploadId}/chunk`, and GET `/api/youtube/uploads/{uploadId}` routes return HTTP 410. The composer has no YouTube upload option, and new Blogger-authored posts reject YouTube embeds as media assets. Optional read-only YouTube discovery is metadata-only external-link information; it never enters Testagram-authored video feeds, creates an embed, or becomes a storage or playback dependency.

Audio and arbitrary document uploads are not supported yet; they must not be silently treated as image or video assets or routed to a competing storage provider.

## Native playback

- Verified direct Blogger CDN URLs are served browser-to-Blogger with byte-range support. Main validates the destination and returns a no-store redirect; the browser and native player request byte ranges directly from Blogger for seeking and recovery, directly from the creator's Blogger CDN. Web uses HTML5 \`<video>\`; Android uses Flutter \`video_player\` backed by ExoPlayer.
- Main returns \`playerMode=native\` only after the direct Blogger URL passes MIME/signature and byte-range verification.
- A tokenized \`https://www.blogger.com/video.g?token=...\` URL is an opaque Blogger-owned player capability, not an MP4 URL. Preserve it exactly and use Blogger's native player in a constrained trusted embed surface when no direct range-playable Blogger URL is available.
- Never scrape the iframe to invent a direct URL. Never relay video bytes through the Worker/CDN or silently substitute a YouTube player.
- Seeking, fullscreen, pause/resume, buffering, retry and Android lifecycle recovery must be verified against real Blogger media.

Cloudflare Cache API may cache explicitly public metadata/feed responses only. Cloudflare Cache API storage and R2 are not part of this flow. Neither is used for media binaries. The Worker and CDN compatibility repository never persist media binaries or cache token-bearing native player capabilities.

## Delivery and security

- The Worker validates ownership and Blogger CDN origin, then returns a bounded no-store redirect. Video bytes and Range requests go directly to Blogger's CDN; the Worker and CDN compatibility repository never relay or store video bytes; video delivery is direct from Blogger without a Worker byte proxy.
- Upload retries are owner/blog/fingerprint scoped. An ambiguous Gmail or Blogger response is reconciled before sending another email or creating another draft.
- Disconnect, lost blog role, deletion and visibility changes invalidate Testagram references and disposable delivery caches.
- Blogger-hosted media is public-origin. It cannot be represented as private media for encrypted DMs, private communities or followers-only posts. Such attachments fail closed.
- Federation distributes only verified public Blogger references and attribution; it never copies the bytes.

## Acceptance gates

- Same Google identity and member-owned connected blog are enforced server-side.
- Real image Mail2Blogger delivery, exact draft reconciliation and hosted-image verification.
- Real Blogger editor video upload, exact post synchronization and native-player verification.
- Web HTML5 playback and Android ExoPlayer direct playback; Blogger token-player fallback.
- Seeking/Range, fullscreen, lifecycle, buffering recovery, duplicate retry, wrong-blog rejection, deletion and private-media denial.
- Production Worker deployment and live-device/provider acceptance are recorded separately from CI.
