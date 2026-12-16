# Optional YouTube source metadata (read-only)

**Status:** Optional external metadata discovery only. YouTube is not a Testagram-authored publishing destination, a media-storage provider, a video player, an embed provider or a playback fallback.

## Ownership and authorization

- Main Worker owns the optional OAuth connection, channel ownership checks, encrypted read-only refresh token, synchronization lease, privacy filtering and disconnect lifecycle.
- The only permitted OAuth scope is `https://www.googleapis.com/auth/youtube.readonly`. Never request `youtube.upload`.
- A channel can be connected to only one Testagram account at a time. A member may pause synchronization, exclude individual public items or disconnect the channel.
- Private and unlisted videos are never added to public discovery.
- Refresh or delete YouTube API metadata within 30 calendar days after collection or disconnect. Do not cache audiovisual bytes or copy thumbnails.

## Data and feed boundary

- D1 may store source-attributed metadata, stable provider IDs, canonical external watch URLs, ownership and synchronization state only.
- No YouTube video bytes, thumbnails, player tokens, iframe HTML or embed URLs are stored as Testagram media.
- External source metadata is not part of the Blogger-native video inventory. It must never be serialized as a playable media URL or passed to the native video player.
- If shown, an external source is a clearly attributed link that opens the provider's canonical page. There is no inline YouTube iframe, YouTube-nocookie player, autoplay integration or player-event tracking.
- The Blogger video feed remains Blogger-only. Testagram-authored video posts are stored in the creator's own connected Blogger blog and played through direct Blogger CDN media or Blogger's tokenized native `video.g` player.
- Federation may serialize a canonical external link as source-attributed ActivityStreams metadata. It must not claim a copied media URL or a playable `contentUrl`.

## Upload and playback prohibition

- Testagram-authored video uploads through YouTube are disabled.
- `POST /api/youtube/uploads`, `PUT /api/youtube/uploads/{uploadId}/chunk` and `GET /api/youtube/uploads/{uploadId}` return HTTP 410.
- No `youtube.upload` scope, resumable upload session, YouTube upload component or YouTube upload worker is part of the active runtime.
- `src/video-embed.ts` accepts only secure, tokenized Blogger `video.g` URLs. YouTube and Vimeo URLs are never converted into embedded players.
- The shared web and Android player supports direct Blogger media and Blogger's native player only. YouTube/Vimeo embeds and playback fallbacks are forbidden.

Actions Rank holds only the versioned cross-repository contract and CI checks for this read-only source boundary; it does not own OAuth credentials, provider synchronization or a separate runtime.

## Release controls

Optional metadata synchronization is disabled unless its read-only OAuth configuration and privacy controls are explicitly verified. Enabling metadata discovery never enables uploading, embedding, autoplay or player dependencies. A passing CI run is not authorization to enable the source feed or change production OAuth settings.

## Verification

- `npm run test:video-embed` verifies that only Blogger tokenized native-player URLs are embeddable.
- `npm run test:youtube-source` verifies read-only metadata normalization, channel ownership, public visibility, deduplication and retention boundaries.
- Main CI verifies that the Worker has no YouTube upload scope or upload-token implementation and that all legacy upload routes return HTTP 410.


## Cross-repository governance

Actions Rank validates this optional read-only metadata contract and its ownership boundaries. It is not a runtime, publishing destination, media host or video player.
