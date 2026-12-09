# ADR: Blogger-backed encrypted media for Compose Post

**Status:** Accepted architectural requirement; implementation is staged and is not yet production-complete.  
**Date:** 2026-12-10  
**Supersedes:** The media-provider choices in `google-owned-identity-and-media.md`. Google OIDC remains the login identity authority; it does not change the media-storage decision.

## Decision

Blogger is the binary attachment store for Testagram media. The browser encrypts each selected image or video before any media bytes leave the authorized device. Blogger receives ciphertext only. Cloudflare Workers route and reconcile uploads; D1 stores metadata and state only. Testagram clients decrypt only after the post's audience and device authorization checks succeed.

Do not silently move media binaries to Drive, YouTube, R2, D1, Cache API, Worker memory, or another provider. Do not upload plaintext to Blogger's native editor as a workaround. If Blogger cannot accept and durably serve the encrypted binary through a supported upload path, report that exact provider limitation and keep the upload blocked rather than violate the storage/security contract.

## Ownership boundaries

| Concern | Authority |
|---|---|
| Sign-in identity | Google OIDC, keyed by stable Google subject |
| Testagram account, handle, social graph, post ownership and audience | Testagram |
| Original media bytes | Authorized device before encryption; never sent in plaintext |
| Binary attachment storage | The member's explicitly connected Blogger blog, ciphertext only |
| Upload routing, status, retry and reconciliation | Cloudflare Worker |
| Metadata, ciphertext hash, provider object reference, access policy and upload state | Cloudflare D1; no binary or decryption keys |
| Decryption and playback | Authorized Testagram devices only |

A Blogger blog is a distinct resource from a Google account. Use only a verified blog linked to the authenticated Testagram member. Never upload into a shared platform-owned blog.

## Required upload protocol

1. The composer validates the selected file's type, size and basic structure locally. The UI creates a preview using an object URL; it must not read the entire file into a second in-memory buffer.
2. The device creates a fresh cryptographically random content-encryption key and nonce for each asset. Encrypt with an authenticated, versioned AEAD format (AES-256-GCM is the initial browser-native candidate). Bind immutable metadata such as asset ID, owner ID, media kind, plaintext size and format version as authenticated additional data.
3. The device computes a bounded-memory ciphertext fingerprint and uploads the ciphertext stream. It never sends the plaintext file, content key, private device key or plaintext thumbnail to the Worker.
4. The Worker authenticates the member, verifies ownership of the selected Blogger blog, enforces limits, streams ciphertext without buffering it, and creates the Blogger attachment/draft using the supported provider upload protocol. It must not apply plaintext image/video signature checks to ciphertext; instead it validates the encrypted envelope header, declared ciphertext length, authenticated metadata, and ciphertext hash.
5. The Worker reads the Blogger object back, verifies the exact ciphertext length and cryptographic hash, and performs a delayed durability/read probe. A 2xx response alone is not success.
6. Only after provider readback succeeds does the Worker register metadata in D1 and return a verified asset reference. Upload jobs are idempotent and reconcile uncertain outcomes without creating duplicate Blogger drafts.
7. The client publishes the post with the encrypted asset reference and key envelope(s). Feed clients first verify post visibility and device authorization, fetch ciphertext, verify its hash, unwrap the content key locally, authenticate/decrypt, and then render an image Blob URL or a video MediaSource/Blob playback pipeline. Never send ciphertext directly to an ordinary `<video>` element and call it playable.
8. Revoke access by invalidating the relevant key envelope/device authorization. Removing a metadata row is not cryptographic revocation if a recipient already copied the content key; explain this limitation.

## Key distribution and authorization

- Device private keys remain device-local and are never stored in D1, Blogger, Worker environment variables, browser localStorage, URLs or logs.
- Each device has a registered public encryption key bound to an authenticated Testagram account and explicit device identity.
- The content key is wrapped to the authorized audience's device keys using an independently reviewed key-agreement/envelope design. Public posts must define an explicit audience policy; do not expose a raw content key in HTML, Blogger content, feed JSON or an unprotected URL.
- Device addition, removal, key rotation, recovery and audience changes must be explicit and auditable.
- Do not invent a home-grown ratchet or claim audited E2EE. Reuse a vetted, browser-capable protocol only after dependency, interoperability and security review. A private-message E2EE proposal is not automatically a public-post media key-distribution implementation.

## Metadata model

D1 may store: opaque asset ID, owner ID, blog ID, Blogger object/post ID, provider URL/reference, media kind, ciphertext MIME/container, plaintext and ciphertext byte counts, chunk/envelope format version, ciphertext SHA-256, upload/verification/playback state, audience policy reference, wrapped-key envelope references, idempotency key and timestamps.

D1 must never store: plaintext media, content-encryption keys, device private keys, raw OAuth tokens in media rows, or long-lived signed upload/session secrets.

## Streaming and memory rules

- Browser-to-Worker: raw `File.stream()` or an equivalent bounded stream; no `FormData` multipart parser that buffers the complete file.
- Worker-to-Blogger: bounded stream composition; no `request.arrayBuffer()`, `request.formData()`, `Blob([wholeFile])` or full-file accumulation.
- Fingerprinting: deterministic chunked SHA-256 tree fingerprint with an explicit version and chunk size. Hash one bounded chunk at a time; never call `File.arrayBuffer()` on the complete file.
- Progress: report transfer progress separately from Blogger verification and final post publication.
- Cancellation: abort the active stream, mark the job safely retryable, and reconcile uncertain provider acceptance before a new upload.

## Video playback

Ciphertext is not a playable video. After authorization, the client must fetch ciphertext, verify it, decrypt locally and provide plaintext bytes only to the local media pipeline. For files within supported browser limits, a Blob URL may be used; for larger/resumable playback, implement authenticated chunk encryption with independently verifiable chunk boundaries and a MediaSource pipeline. Do not create a public plaintext proxy or cache decrypted media at Cloudflare.

## Release gates

A feature is not complete until all of these pass:

- Browser tests prove no plaintext bytes, key material or private keys are sent to the Worker.
- Frontend and Worker tests prove bounded memory, chunk fingerprint stability, cancellation, retry and idempotency.
- Worker tests prove ciphertext envelope validation, size/hash verification, ownership enforcement and no plaintext persistence.
- A dedicated non-production Blogger blog proves encrypted image and video upload, readback, delayed durability, retrieval and exact ciphertext hash equality.
- Desktop and Android browser acceptance proves image preview, post publication, authorized decryption, video playback, reload, retry and failure messaging.
- Unauthorized devices and users cannot retrieve or decrypt media.
- Production deployment and domain routing remain based on `Trendyzima/blogger-and-GitHub-`; no DNS change is part of this work.

## Current implementation status

The streaming branch reduces Worker buffering and verifies Blogger draft readback for the current plaintext candidate path. The composer fingerprint was changed to bounded-memory chunk hashing. These are useful transport improvements, but they do **not** satisfy this ADR yet: client-side encryption, key envelopes, ciphertext-aware Worker validation, authorized feed decryption, encrypted video playback, and live Blogger durability probes remain unimplemented or unproven. Do not merge or deploy the plaintext path as the completed Testagram media feature.
