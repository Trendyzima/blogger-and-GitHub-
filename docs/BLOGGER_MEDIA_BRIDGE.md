# Testagram Blogger Media Bridge

## Current upload contract

Blogger remains the canonical binary store for Testagram-authored images and videos. Testagram's authenticated Worker route `POST /api/media/upload` sends selected media from the composer to Blogger through the `posts.insert` multipart upload protocol. The Worker creates an unpublished media draft, reads it back, verifies the draft marker and media reference, and only then registers a D1 metadata record.

The route is intentionally experimental until a dedicated non-production Blogger account proves image and video upload, delayed URL/player durability, and playback after the temporary draft lifecycle. Google documents the `posts.insert` JSON resource operation; generated Blogger API clients expose `uploadType` / `uploadProtocol` setters, but those generic setters alone do not prove that binary ingestion is stable for every Blogger account or media type. See [posts.insert](https://developers.google.com/blogger/docs/3.0/reference/posts/insert) and [the generated request reference](https://developers.google.com/resources/api-libraries/documentation/blogger/v3/java/latest/com/google/api/services/blogger/Blogger.Posts.Insert.html).

## User flow

1. A signed-in Testagram user chooses a photo or video locally and writes a caption.
2. Testagram uploads directly to its authenticated Worker API; the browser displays transfer progress and keeps the original idempotency key for recovery.
3. The Worker checks connected-blog ownership, size, MIME type and binary signature, then sends the multipart upload to Blogger as an unpublished draft.
4. The Worker reads the draft back and verifies the media reference. Direct media URLs are checked for Blogger origin, MIME, signature and byte-range support; Blogger-native video player URLs are separately allowlisted and rendered in an iframe.
5. Only verified media is registered in D1 and becomes selectable for a post.
6. If Blogger's response is uncertain, Testagram reconciles the original draft and never blindly creates a duplicate.

## Safety and limitations

- No Google cookies, private upload endpoints, undocumented request signatures or Blogger editor automation are extracted or replayed.
- The route requires a Testagram session and ownership of the connected Blogger blog.
- D1 stores ownership, media metadata, upload fingerprints and lifecycle state only. Media bytes remain on Blogger.
- A Blogger-native video player is not mislabeled as a direct MP4/WebM URL and does not pass through the byte-range video proxy.
- `POST /api/upload` is a disabled legacy route and is not the same as `/api/media/upload`.
- Live integration probes are required before calling the multipart ingestion path production-ready.
