# Blogger video playback and delivery

## Ownership and delivery model

Testagram does not become the owner or permanent storage location for member videos. Each creator continues to publish through their own Blogger blog. The public video index stores discovery metadata and a reference to the creator's original media/player URL.

For direct Blogger-hosted video files, Testagram assigns the validated original Blogger CDN URL directly to the browser's native video element. There is no Worker redirect, byte relay, or Worker streaming hop in the feed playback path. The browser requests media bytes, byte ranges, seeks, and buffering directly from Blogger's CDN. This is the preferred and primary delivery path.

The legacy `/media/proxy` redirect endpoint may remain for older registered-media references during compatibility, but new feed entries must not generate or depend on it. If retained, it must remain redirect-only, accept only GET/HEAD, reject credentials, non-HTTPS schemes, ports and unapproved hosts, and never cache signed URLs or relay video bodies. Direct CDN playback must not fall back to that endpoint automatically.

Blogger native editor uploads that use `www.blogger.com/video.g?token=...` are not direct MP4 URLs. They remain embedded in Blogger's native player. The opaque token is preserved; Testagram must not attempt to manufacture a direct media URL from it.

## Player behavior

- Direct Blogger-hosted MP4/WebM/Ogg files use Testagram's own native HTML5 video player. YouTube and Vimeo are not player providers, upload destinations, feed dependencies, or fallback hosts.
- Blogger's signed `video.g` URLs remain in Blogger's own native player because Blogger does not expose a supported direct-file URL for those opaque tokens. Testagram never converts them into YouTube embeds.
- Native video elements show a buffering status for `loadstart`, `waiting` and `stalled`, clear it on `canplay` / `playing`, and expose a retry action after a fatal media error.
- Only visible cards should autoplay; inactive/off-screen videos are paused and distant sources are not eagerly loaded.
- The player frame uses `object-fit: contain` so portrait and landscape source footage is not silently cropped. Empty frame space uses the player background.
- Blogger iframe controls remain Blogger-owned. Cross-origin iframe controls cannot be reliably manipulated by Testagram's page JavaScript; do not promise custom seek/volume controls for Blogger's native iframe unless Blogger exposes a supported player API.

## Virtual CDN responsibilities

Cloudflare Worker is a control-plane and metadata layer, not a video-byte delivery dependency. It may still be used for authenticated account operations, public-post indexing, feed discovery, ownership checks, and resolving Blogger's native `video.g` token from a public post. Direct-file playback must remain browser-to-Blogger CDN. Its responsibilities are:

1. Validate media origin and creator/post ownership when indexing or issuing a source reference.
2. Keep public discovery metadata and poster references separate from signed playback tokens.
3. Use short-lived/no-store handling for token-bearing native player URLs.
4. Allow the browser to fetch media and byte ranges directly from Blogger's CDN without a Worker redirect or proxy.
5. Recover visibly from origin failures with an explicit retry path; never silently replace a member's Blogger video with another account's media.

## Acceptance checklist

- [ ] Network inspection confirms direct browser requests to the Blogger CDN and no `/media/proxy` request for feed video playback.
- [ ] Real public Blogger MP4 plays in Chrome Android and desktop Chromium.
- [ ] Seeking near the beginning, middle and end produces correct range responses from Blogger.
- [ ] Portrait and landscape clips preserve their full frame.
- [ ] Scroll away pauses playback; returning to the card allows playback again.
- [ ] Offline/origin failure displays an error and retry; recovery succeeds after connectivity returns.
- [ ] Blogger native `video.g` token player opens inline and its own controls work.
- [ ] The public video feed contains only verified member-owned Blogger videos; external YouTube/Vimeo embeds are not promoted into playback.
- [ ] Private blogs and private Testagram profiles remain excluded from public discovery.
- [ ] Creator media remains on the creator's own Blogger account.
- [ ] Android and desktop real-device checks are recorded separately from automated/static tests.

Automated source-level tests do not substitute for the real authenticated Blogger playback checks above.
