# Private-message media confidentiality

**Status: blocked by storage and key-lifecycle integration.** Direct messages remain text-only. Do not attach registered public Blogger media to a private conversation, and do not re-open the closed public-media implementation from PR #357.

## Current implementation facts

- `POST /api/messages` accepts a recipient and text body. The Worker encrypts the text at rest with the application encryption key before inserting it into `direct_messages`. This is server-side encryption at rest, not end-to-end encryption.
- The direct-message UI has no attachment picker and the message model contains no media reference.
- The public Blogger media registry and `/media/{assetId}` delivery path are for public media. A participant check on the message JSON does not protect a public Blogger origin URL.
- The public `POST /api/media/upload` route is the authenticated Mail2Blogger image-ingestion path for public surfaces only. It verifies the signed-in owner and connected Blogger blog; it is not a direct-message attachment route. The legacy arbitrary URL registration `POST /api/media` returns HTTP 410.
- Testagram already has useful client-side primitives: chunked AES-256-GCM media encryption, P-256 ECDH/HKDF device-key envelopes, a non-extractable IndexedDB device-key vault, and an authenticated device registry. These primitives are not yet integrated into direct messages.
- The current media wire-format v1 exposes MIME type and plaintext byte length in its header. The current key-envelope context binds an asset ID and recipient device ID, but not a conversation or message ID. Do not claim these existing v1 primitives alone provide the complete private-message protocol.
- Blogger image ingestion is not a byte-preserving ciphertext store: Blogger may optimize or transform uploaded images, and its supported native video workflow is not an opaque encrypted-object upload contract. A transformed ciphertext object cannot be reliably decrypted.

## Confidentiality guarantee required before enabling attachments

The server, Blogger, public URL holders, and storage operators must never receive plaintext attachment bytes or an unwrapped attachment content key. Only devices explicitly authorized for the conversation may decrypt an attachment. A public or copied object URL may reveal ciphertext and limited transport metadata, but must never be sufficient to recover plaintext.

Message text's current server-side encryption-at-rest guarantee must not be described as end-to-end encryption.

## Required protocol

### 1. Client-side encryption

- Generate a fresh random AES-256-GCM content key for every attachment.
- Encrypt bounded chunks in the browser before any network or provider upload. Use unique per-chunk nonces and authenticated additional data binding protocol version, conversation ID, message ID, attachment ID, and chunk index.
- Use a versioned private-media format that does not expose the original MIME type or exact plaintext length in a public header. Keep only the minimum opaque transport metadata outside the ciphertext.
- Reject truncation, extra trailing bytes, invalid chunk manifests, nonce reuse, unsupported algorithms, and authentication failures. Never render a partially authenticated plaintext stream.
- Never send plaintext files, raw content keys, private JWKs, or unwrapped keys to the Worker.

### 2. Per-device key envelopes

- Require each participant device to register a valid public encryption key. Private device keys remain non-extractable and local to the device vault.
- Wrap the attachment content key separately for every active device belonging to every conversation participant, including the sender's own devices.
- Bind each envelope cryptographically to the conversation ID, message ID, attachment ID, protocol version, and recipient device ID. The existing v1 envelope is not sufficient for this binding without a versioned extension.
- Store only opaque key envelopes and public device-key metadata server-side. An envelope for one device or attachment must not be retargetable to another.
- Fetch envelopes only after authenticating the requester and rechecking current conversation membership, block state, attachment/message association, and device status.

### 3. Ciphertext storage and delivery

- The binary store must preserve ciphertext bytes exactly. It must support bounded streaming upload/download, object identity, integrity checks, lifecycle deletion, and no implicit image/video transcoding.
- Blogger remains the canonical store for public images and videos. Its image optimization and native video workflows do not establish a supported byte-preserving encrypted-object contract. Do not put ciphertext through Mail2Blogger, Blogger image optimization, public media registration, or the public `/media/{assetId}` route.
- D1 stores attachment metadata, conversation/message relationships, object identifiers, ciphertext lengths, hashes, and key envelopes only. It must not store media binaries.
- No alternate permanent object store (including R2 or a third-party provider) is approved by this document. Selecting one requires an explicit architecture decision and a reviewed retention, access, cost, and deletion policy. Until then, private attachments remain disabled.
- A retrieval endpoint must authorize the conversation participant and active recipient device before returning ciphertext. Use `Cache-Control: no-store`, strict origin policy, bounded range handling, and no redirects to an origin that serves plaintext.

### 4. Authorization, revocation, and deletion

- Every upload, metadata read, envelope read, and ciphertext retrieval checks authenticated sender ownership, conversation participation, block state, message visibility, attachment-to-message binding, and device status.
- Never trust client-supplied conversation IDs, message IDs, attachment IDs, recipient lists, object keys, or Blogger URLs without resolving them against server-owned rows.
- Revoking a device prevents future envelope retrieval and future key distribution to that device. It cannot erase plaintext or keys that device already downloaded. Document this limitation honestly.
- A newly registered device does not automatically receive historical attachment keys. Historical access requires an explicit authorized re-enveloping flow from an existing authorized device.
- Deletion removes message metadata, envelopes, and stored ciphertext according to the approved provider's deletion guarantees. Do not claim deletion from public Blogger origins while those origins remain reachable.

## Release gates

Private attachment UI must remain absent until all of the following exist and pass:

1. An approved byte-preserving ciphertext object store and tested deletion lifecycle.
2. Versioned, conversation-bound media encryption and key-envelope formats.
3. Participant/device key discovery and per-device envelope persistence.
4. Participant-, block-, and device-authorized upload, metadata, envelope, and ciphertext routes.
5. Tests proving a non-participant, blocked user, revoked device, copied link, direct-origin request, and unrelated conversation cannot obtain plaintext or an unwrapped key.
6. Migration, retry, duplicate-upload, lost-response, key-rotation, and deletion recovery tests.
7. Real desktop/mobile browser acceptance across two distinct participant accounts and multiple devices.

Until these gates pass, preserve text-only direct messaging and reject attempts to attach public Blogger media to private conversations.
