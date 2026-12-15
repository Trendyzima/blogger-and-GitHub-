# Blogger video playback and delivery

## Ownership and delivery model

Testagram does not become the owner or permanent storage location for member videos. Each creator continues to publish through their own Blogger blog. The public video index stores discovery metadata and a reference to the creator's original media/player URL.

For direct Blogger-hosted video files, the Testagram Worker validates the HTTPS origin against the Blogger media host allow-list and responds with a no-store redirect to that original URL. The browser then requests the media bytes from Blogger directly. This keeps large responses, byte-range requests, seeking and buffering off the Worker data path.

The Worker must not cache signed media URLs or relay video bodies through a generic proxy. The redirect handler accepts only GET/HEAD, rejects credentials, non-HTTPS schemes, ports and unapproved hosts, and checks the registered MIME type when available.

Blogger native editor uploads that use `www.blogger.com/video.g?token=...` are not direct MP4 URLs. They remain embedded in Blogger's native player. The opaque token is preserved; Testagram must not attempt to manufacture a direct media URL from it.

## Player behavior

- Blogger native player and YouTube embeds share the same feed-card and visibility lifecycle.
- Native video elements show a buffering status for `loadstart`, `waiting` and `stalled`, clear it on `canplay` / `playing`, and expose a retry action after a fatal media error.
- Only visible cards should autoplay; inactive/off-screen videos are paused and distant sources are not eagerly loaded.
- The player frame uses `object-fit: contain` so portrait and landscape source footage is not silently cropped. Empty frame space uses the player background.
- Provider iframe controls remain provider-owned. Cross-origin iframe controls cannot be reliably manipulated by Testagram's page JavaScript; do not promise custom seek/volume controls for Blogger's native iframe unless Blogger exposes a supported player API.

## Virtual CDN responsibilities

The virtual CDN is a control-plane and metadata layer, not a video-byte relay:

1. Validate media origin and creator/post ownership before issuing a source reference.
2. Keep public discovery metadata and poster references separate from signed playback tokens.
3. Use short-lived/no-store handling for token-bearing native player URLs.
4. Allow the browser to fetch byte ranges directly from Blogger's CDN.
5. Recover visibly from origin failures with an explicit retry path; never silently replace a member's Blogger video with another account's media.

## Acceptance checklist

- [ ] Real public Blogger MP4 plays in Chrome Android and desktop Chromium.
- [ ] Seeking near the beginning, middle and end produces correct range responses from Blogger.
- [ ] Portrait and landscape clips preserve their full frame.
- [ ] Scroll away pauses playback; returning to the card allows playback again.
- [ ] Offline/origin failure displays an error and retry; recovery succeeds after connectivity returns.
- [ ] Blogger native `video.g` token player opens inline and its own controls work.
- [ ] YouTube and Blogger cards retain consistent feed layout and visibility behavior.
- [ ] Private blogs and private Testagram profiles remain excluded from public discovery.
- [ ] Creator media remains on the creator's own Blogger account.
- [ ] Android and desktop real-device checks are recorded separately from automated/static tests.

Automated source-level tests do not substitute for the real authenticated Blogger playback checks above.
