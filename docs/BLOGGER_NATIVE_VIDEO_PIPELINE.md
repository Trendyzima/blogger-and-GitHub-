# Blogger-native video pipeline

Status: implementation contract and source changes on the integration branch; live Blogger and Android acceptance still required.

## Canonical storage

Every Testagram-authored image or video is stored in the creator's own connected Blogger blog. Testagram does not upload creator media to a shared Blogger account, YouTube, R2, B2, or a CDN origin. Main Worker D1 stores verified metadata and ownership references only.

Google's Blogger Help describes image insertion and video upload through the Blogger editor. It also notes that Blogger optimizes uploaded images, and that a blog owner/author can manage videos uploaded to that blog. The supported native video workflow therefore uses Blogger's editor, not an invented Blogger API binary-upload endpoint.

References:
- https://support.google.com/blogger/answer/41641
- https://support.google.com/blogger/answer/154172
- https://developers.google.com/blogger/docs/3.0/reference/posts/insert

## One shared lifecycle

1. Flutter or web selects a local file and selects a connected blog returned by Main.
2. Main checks the authenticated Testagram user, the connected Blogger account, the member's writable blog role, MIME/size and idempotency fingerprint.
3. For images, Main uses the member's authorized Gmail Mail2Blogger address. Gmail acceptance is only a transport receipt; Main reconciles the marked Blogger draft and verifies the actual Blogger-hosted image before registration.
4. For videos, Main creates a metadata-only Blogger draft and returns its exact post ID and editor URL. `binaryUploaded:false` is intentional. The creator completes the binary upload with Blogger's native Insert video control and saves the same draft.
5. Main synchronizes that exact post ID, checks the provider marker and connected blog, discovers the real Blogger video player/direct media, verifies the media reference and registers one `media_assets` record.
6. The same verified asset ID is consumed by the web composer and Flutter. Main attaches the asset to the same Blogger draft and updates/publishes that post; it must not create a second caption-only post.
7. Ranking and Federation receive the canonical Blogger post/media reference. CDN code validates delivery behavior only and never becomes the permanent origin.

## Playback contract

- A verified direct Blogger CDN video URL with byte-range support is played by HTML5 `<video>` on web and Flutter `video_player`/Android ExoPlayer on Android.
- A Blogger `https://www.blogger.com/video.g?token=...` reference is a provider-owned player capability, not a direct MP4 URL. Preserve it exactly and render Blogger's native player in a constrained trusted embed surface when no direct range-playable Blogger URL exists.
- Never scrape the token iframe to invent a direct URL. Never proxy the video bytes through the Worker or CDN. Preserve seeking, fullscreen, buffering/retry, pause/resume and Android lifecycle behavior.
- YouTube upload sessions are retired with HTTP 410. The Blogger video feed is Blogger-only. Optional read-only YouTube source discovery, if enabled, is a separate external-source feature and is not a storage or playback dependency for Testagram-authored media.

## Privacy and account safety

- The Testagram Google identity and Blogger connection are verified server-side; matching email text alone is not sufficient.
- Every upload and media attachment is scoped to the authenticated owner and a writable connected blog.
- Public Blogger URLs are public-origin media. They must not be represented as private attachments for encrypted DMs, private communities or followers-only posts.
- Repeated requests with the same idempotency key reconcile the existing job. Do not create duplicate drafts or send duplicate emails while an outcome is ambiguous.
- Deletion, disconnect and blog-role changes must invalidate the media index and revoke Testagram references; public-origin media cannot be made private merely by hiding its URL.

## Acceptance gates

- Real Google identity matching and connected-blog discovery.
- Real Mail2Blogger image delivery, draft reconciliation and hosted-image verification.
- Real Blogger editor video upload, exact draft synchronization and native player verification.
- Web direct-video playback and token-player fallback.
- Android ExoPlayer direct-video playback plus trusted Blogger-native embed fallback.
- Seeking, range requests, fullscreen, orientation/lifecycle, buffering recovery and retry.
- Duplicate-upload recovery, wrong-blog rejection, stale/revoked ownership, and private-media fail-closed tests.
- Production Worker deployment and live-device acceptance reported separately from CI.
