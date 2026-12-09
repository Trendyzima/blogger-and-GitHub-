# Testagram E2EE and Blogger-backed private attachments

**Status:** Architecture decision / implementation contract (not a claim of deployed E2EE)  
**Repository:** `Trendyzima/blogger-and-GitHub-`  
**Scope:** Direct messages and private-message attachments only. Public posts and their Blogger media pipeline remain unchanged.

## 1. Current-state evidence

The current direct-message implementation is server-decryptable:

- `worker/index.ts` derives the `dm-message-encryption` key from `APP_CRYPTO_SECRET || BLOGGER_CLIENT_SECRET`.
- `POST /api/messages` receives `{toUserId, body}` in plaintext, calls `encryptMessage(body, env)`, and stores the result in `direct_messages.body`.
- Both conversation and inbox GET handlers call `decryptMessage` before returning message bodies.
- `src/main.tsx` sends plaintext JSON to `POST /api/messages`, polls inbox and thread endpoints, and renders returned message text.
- `direct_messages` stores sender, recipient, body, timestamps and read state. It has no device identity, prekey, session, ciphertext-version or attachment-key model.

This is application-level encryption at rest, **not end-to-end encryption**. Existing records must remain labelled legacy/server-encrypted. Do not claim historical messages were E2EE.

The existing Blogger media contract is separate and must be preserved:

- `POST /api/media/upload` is the Testagram-native upload path.
- It sends multipart binary to Blogger, creates an unpublished Blogger draft, reads the draft back, verifies the media reference, then records metadata in D1.
- The current route buffers a request up to approximately 25 MiB and applies image/video MIME and file-signature verification.
- Public media assets use `media_assets` and existing Blogger URL verification/delivery. This path must not be silently changed for ordinary public posts.

## 2. Security objectives

For newly opted-in private conversations:

1. Plaintext is created, read and rendered only on authorized client devices.
2. The Worker, D1, Blogger, notification provider and logs receive no message plaintext, attachment plaintext, attachment key or device private key.
3. Each device has a cryptographic identity. Private keys and ratchet/session state remain device-local.
4. The protocol provides authenticated asynchronous session establishment, forward secrecy and post-compromise recovery through a vetted ratchet design.
5. Public-key changes, device additions and revocations are explicit, visible and fail closed where trust cannot be established.
6. The server remains responsible for account authentication, authorization, rate limits, blocking, delivery, retention and abuse controls; those responsibilities do not require message decryption.

E2EE does not protect against compromised endpoints, malicious application code delivered to a browser, screenshots, unlocked-device access, or a user deliberately forwarding content.

## 3. Protocol and dependency decision

Do not use the archived `signalapp/libsignal-protocol-javascript` package. Do not assume `@signalapp/libsignal-client` is a browser bundle: Signal's repository describes native Node prebuilds and says external use is unsupported.

An initial browser-capable candidate review identified `@open-e2ee/signal-protocol-sdk`. It advertises browser support, PQXDH, Double Ratchet, multi-device sessions, safety numbers and encrypted attachments. Its published policy also explicitly says:

- It is an independent implementation, not affiliated with Signal Messenger and not wire-compatible with Signal/libsignal.
- It has not been audited by an independent security firm.
- Its JavaScript timing behavior is best-effort, not a constant-time guarantee.
- Browser storage inherits the application's XSS and endpoint security boundary.

**Decision:** bounded technical spike only; not approved for production and not represented as audited or canonical Signal Messenger cryptography. The package's current npm release at the time of this review is `15.1.0` (MIT OR Apache-2.0). Pin an exact release and integrity hash for any spike; do not use `@latest` or a floating range. The release is very recent, so treat it as a candidate rather than a mature, independently validated dependency.

The SDK explicitly describes itself as an independent Signal-derived wire profile, not wire-compatible with Signal Messenger or `libsignal`. Its published deviations include a composite X25519 + Ed25519 identity instead of Signal's Curve25519/XEdDSA identity, Ed25519 prekey signatures, a different PQXDH/ML-KEM profile, and distinct message/address encodings. Safety numbers from this SDK cannot be compared with Signal Messenger. Its own security policy says JavaScript cannot provide a hard constant-time guarantee or guaranteed memory erasure. Its assurance document says its engineering tests and fixtures are private, so the public repository cannot independently reproduce all reported results. No independent third-party cryptographic audit is identified in the reviewed materials.

**Decision gate:** do not present this package as “Signal-compatible”, and do not put it into production private messaging until a cryptographic reviewer assesses its source, deviations, dependency chain, protocol-state persistence, browser implementation and recovery model. If Testagram requires interoperability with Signal Messenger, this candidate is disqualified. If an independent profile is acceptable, a test-only spike can evaluate it without changing production messages.

The browser guide documents an encrypted OPFS/SQLite store and an IndexedDB store. It explicitly warns that same-origin JavaScript can access browser-held records and key material; neither option is a secure enclave. The OPFS store requires CSP permission for `'wasm-unsafe-eval'`; IndexedDB is the fallback. The repository's inspected `vite.config.ts` and `wrangler.toml` do not establish a Content Security Policy. This does not prove the deployed host lacks one, but the actual static-host response headers must be inspected before selecting the store. Concurrent tabs also need a single-writer coordination strategy for ratchet state. These constraints require tests on the real Testagram origin and supported Android browsers.

The SDK's `SignalProtocolRemoteObjectStore` contract requires `createUpload` and `createDownload`; completion, reconciliation, abandonment and deletion are optional capabilities with explicit durability semantics. The client expects short-lived upload/download operations and opaque object IDs. The SDK's shipped remote stores are S3 and Convex/R2, not Blogger. A Blogger adapter must therefore implement the exact interface and lifecycle semantics, including account-scoped idempotency, recipient authorization, content-length/digest verification, deletion behavior and opaque object handles. This is not a URL substitution.

Protocol profile and implementation version must be explicit in every encrypted envelope so future migrations do not guess how to decode data.

## 4. Target message architecture

### Client

- Generate per-device identity and protocol key material using the selected vetted SDK.
- Persist private identity, prekeys and ratchet/session state in a device-local adapter. Never upload private keys to D1 or Blogger.
- Publish only public identity/prekey material through authenticated Worker endpoints.
- Verify a contact's identity using a safety-number or equivalent authenticated comparison. First contact must be shown as unverified until the user completes verification.
- Encrypt message content before any network request. The client sends only a versioned ciphertext envelope.
- Decrypt only after validating sender device, recipient device, protocol version and envelope structure.
- Do not put plaintext in browser logs, analytics, push payloads, URL parameters or crash reports.

### Worker and D1

- Authenticate the Testagram account independently of message encryption.
- Provide device registration, public-key bundle retrieval, signed-prekey rotation, atomic one-time-prekey consumption, device revocation and ciphertext delivery endpoints.
- Store public identity keys, public prekeys, device status, opaque ciphertext envelopes, delivery/read state and minimal routing metadata.
- Make one-time-prekey consumption atomic (transaction/batch with conditional update) to prevent two senders from consuming the same key.
- Never derive a message decryption key from `APP_CRYPTO_SECRET`, `BLOGGER_CLIENT_SECRET`, Cloudflare secrets or Google Cloud KMS.
- Remove server-side `decryptMessage` from the new E2EE path. Do not decrypt E2EE messages in Worker handlers.
- Inbox previews must say “Encrypted message” or use a client-side locally cached preview. Server-side search, moderation classifiers and notifications must not receive plaintext.
- Preserve block checks, recipient authorization, abuse rate limits and read/delivery receipts without decrypting content.

### Migration

- Keep old rows as `legacy_server_encrypted` (or an equivalent explicit state).
- New conversations/devices negotiate E2EE only when both sides support it. Never silently downgrade an established E2EE conversation to plaintext or legacy encryption.
- A user may view old messages through the existing legacy path while they exist, with a clear legacy label. Do not bulk re-encrypt old server-held records and claim that retroactively makes them E2EE.
- Define opt-in, device-loss and recovery behavior before enabling E2EE by default. Recovery must not create a hidden server-side decryption key.

## 4A. Blogger API compatibility findings

The current Testagram route constructs a multipart request to `/upload/blogger/v3/blogs/{blogId}/posts?uploadType=multipart`, placing a Blogger post resource and the media bytes in separate parts. That is the behavior in the repository; it is not yet evidence of a stable, documented encrypted-object API.

The Google Blogger v3 Discovery document was inspected directly. It exposes a global `uploadType` query parameter, but the `blogger.posts.insert` method definition contains a JSON `Post` request and does **not** declare a `supportsMediaUpload` or `mediaUpload` block. Google-generated Java client references expose generic `setUploadType` / `setUploadProtocol` methods on request classes, but those generic setters alone do not prove that Blogger posts.insert accepts arbitrary binary media. A real authenticated test is required. See the official [Blogger discovery document](https://www.googleapis.com/discovery/v1/apis/blogger/v3/rest), [posts.insert reference](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), and [generated client reference](https://developers.google.com/resources/api-libraries/documentation/blogger/v3/java/latest/com/google/api/services/blogger/Blogger.Posts.Insert.html).

**Required compatibility experiment on a disposable connected Blogger blog:**

1. Create a random 1 MiB binary fixture and encrypt it in the browser. Include bytes that are deliberately not a valid JPEG, PNG, WebP, MP4 or WebM.
2. Submit only ciphertext using the current multipart upload mechanism, with an opaque draft title/label and an encrypted-object media part content type such as `application/octet-stream`. Never use the original filename, MIME type, title, alt text, recipient ID or plaintext metadata.
3. Retrieve the resulting draft and identify the provider media reference. Download the provider object and compare exact byte length and SHA-256 digest with the browser's ciphertext.
4. Repeat at representative larger sizes within the current upload limit. Check whether Blogger rejects, transforms, transcodes, strips or rewrites the binary, and whether the retrieved bytes remain byte-for-byte identical.
5. Verify that the post remains an unpublished draft, is not included in public feeds, and can be deleted/reconciled after interrupted uploads. Record actual HTTP status, response shape, retrieval status, byte count and digest; redact OAuth tokens and private URLs.
6. Run the test again from a second account/device and after a delay to prove durable retrieval, not just immediate upload success.

Until that experiment passes against a real Blogger account, mark Blogger ciphertext-object compatibility **unverified**. Do not loosen the existing public-media signature checks to make ciphertext pass. Keep public media upload behavior unchanged.

### Worker-mediated object-store adapter

The SDK's adapter contract expects a short-lived upload URL. Blogger does not expose an S3-style presigned object PUT operation in the reviewed API. The compatible design, if the experiment succeeds, is therefore a **Testagram Worker-mediated broker**:

- Browser calls an authenticated reservation endpoint with retry-stable `requestId`, ciphertext content length, content type and SHA-256 digest.
- Worker scopes that request to the authenticated Testagram user, creates a random canonical object ID and private Blogger draft marker, persists an upload reservation in D1, and returns a short-lived, one-use Testagram Worker upload URL. No Blogger OAuth token or provider credential reaches the browser.
- Browser PUTs ciphertext to that URL. Worker validates the capability, owner, expiry, exact size, content type and digest, then forwards the ciphertext to Blogger. The Worker may handle ciphertext bytes but must never receive plaintext or the attachment key.
- Worker retrieves the stored Blogger object and verifies byte-for-byte length and SHA-256 before marking the upload complete. Unknown outcomes remain `unknown`; the same request ID is reconciled, never blindly uploaded again.
- The recipient receives an opaque object ID and read capability inside the E2EE message. Worker stores only a digest of the read capability and authorizes downloads against the exact object/recipient grant. The download URL is short-lived; the Worker returns ciphertext only.
- The private Blogger draft uses opaque metadata only. It must not contain original filenames, plaintext MIME type, thumbnails, recipient identities, message text or attachment keys.
- D1 records object ownership, Blogger blog/post/media references, ciphertext length/digest, state, idempotency and capability digests. It does not store attachment plaintext, media keys or private device keys.

This Worker-mediated flow means Cloudflare is a ciphertext relay/proxy, not an object decryption service. It also means upload/download traffic passes through the Worker and must be bounded and load-tested. Do not claim direct browser-to-Blogger upload if the Worker is proxying it.

## 5. Blogger-backed private attachment design

Blogger remains the canonical binary store. Add a **separate private-attachment mode**; do not change the public `/api/media/upload` contract or public `media_assets` semantics.

1. The sender selects a file inside Testagram.
2. The browser encrypts it locally with a fresh random attachment content key. Use an authenticated, versioned chunk/container format with unique nonces per chunk, authenticated chunk indexes and attachment identity. Encrypt the manifest (original filename, MIME type, dimensions/duration and other sensitive metadata) too.
3. The attachment content key is delivered to each authorized recipient device inside that recipient's E2EE message/session. It is never sent to the Worker as plaintext.
4. The browser uploads only ciphertext to a distinct authenticated private-attachment endpoint. The Worker relays ciphertext to the user's connected Blogger destination using the existing Blogger upload mechanism.
5. Blogger stores opaque ciphertext. D1 stores only owner, Blogger destination/reference, ciphertext byte length, upload lifecycle/idempotency state, protocol/container version and non-sensitive routing fields. Use a dedicated private attachment table or equivalent isolation; do not put the original filename/MIME/alt text in existing plaintext media metadata columns.
6. Recipient devices download ciphertext, authenticate/decrypt locally, and only then render or play it.

### Encrypted-object lifecycle and privacy

- Use a unique random content key per attachment. The E2EE message carries the key and authenticated pointer; the object store and Worker receive neither.
- Use an authenticated chunk/container format with per-chunk nonce uniqueness, chunk indexes bound as associated data, a final manifest and whole-object digest. Do not invent a bespoke cryptographic container; use the selected SDK's attachment format after its source/API has been pinned and reviewed.
- The SDK's documented browser attachment path has a device-local durable upload queue. Configure a realistic `maxPreparedUploadBytes` from actual device storage budget and implement the required atomic prepared-upload store. Queue ciphertext and the private pointer together; do not put the queue or ratchet state in D1.
- The SDK's file guide describes segmented encryption but its convenience streaming functions still accept and return complete byte buffers. Do not assume this gives true constant-memory streaming. Retain the current conservative upload cap until Android low-memory tests and a real large-file pipeline pass.
- A Blogger URL may be fetchable by anyone who obtains it. That is acceptable only for confidentiality if the bytes are strong ciphertext and the key remains inside the E2EE message; it still leaks access patterns and object size. Prefer Worker authorization and proxying when Blogger's retrieval behavior permits it.
- Deleting a Blogger draft/object is best-effort storage cleanup, not cryptographic revocation. A recipient who has already downloaded ciphertext and received its key can retain plaintext or copies. Never promise remote recall or guaranteed deletion from caches/backups.

### Blogger-specific constraints

- The current media verifier expects real image/video signatures and original MIME types. A ciphertext blob will not have those signatures. Add a distinct encrypted-object verification path that checks Blogger origin, HTTPS, redirect policy, bounded response size and byte integrity without pretending ciphertext is an MP4/JPEG.
- Encrypted attachments must use a direct retrievable Blogger binary reference. A Blogger-native video iframe/player cannot decrypt the content and must be rejected for private encrypted attachments.
- Do not publish private Blogger draft URLs in public Blogger posts, public feeds or unencrypted notifications. Treat URLs as sensitive bearer-like references even though encryption protects the bytes.
- The current 15 MiB image / 25 MiB video limits and Worker request buffering are not a scalable large-video transport. The first safe MVP should retain bounded limits and prove upload/retrieval; a later resumable/chunked transfer and browser playback design needs separate performance testing.
- Standard HTML video playback, Blogger transcoding, server thumbnails, server moderation and server-side media processing cannot inspect encrypted bytes. Decryption and playback must occur on authorized clients. For large video, design authenticated chunk retrieval and client-side playback (for example, a carefully tested MediaSource path) before increasing limits.
- Public feed media, public post publishing and the existing Blogger upload flow continue to use the current unencrypted public-media contract.

## 6. Proposed API/data boundaries (not yet implemented)

Suggested endpoint families:

- `POST /api/dm/devices`: register device and public identity material.
- `GET /api/dm/prekeys/:userId`: fetch recipient device bundles.
- `POST /api/dm/prekeys/consume`: atomically consume one-time public prekeys.
- `POST /api/dm/devices/:deviceId/revoke`: revoke a device and invalidate future delivery.
- `POST /api/dm/envelopes`: accept ciphertext-only envelopes.
- `GET /api/dm/envelopes`: retrieve ciphertext-only envelopes for authorized devices.
- `POST /api/dm/attachments`: accept ciphertext-only attachment bytes and forward them to Blogger.
- `GET /api/dm/attachments/:id`: authorize and stream/download the stored ciphertext.

Suggested D1 entities (final schema depends on selected SDK's audited storage contract):

- `dm_devices`: user/device IDs, public identity key, device status, protocol profile/version, created/revoked timestamps.
- `dm_signed_prekeys`: device ID, public key, signature, key ID, expiry/rotation state.
- `dm_one_time_prekeys` and post-quantum prekey records: public material, unique IDs, consumed state.
- `dm_envelopes`: sender/recipient device IDs, ciphertext, protocol/message version, delivery/read state and opaque timestamps.
- `dm_encrypted_attachments`: owner, Blogger blog/post/reference, ciphertext size, upload state, idempotency key, encrypted-container version; no plaintext filename or MIME metadata.

Do not create schema based on guessed SDK internals. Confirm the SDK's storage adapter interfaces and transaction requirements first.

## 7. Acceptance criteria

A feature flag may expose E2EE only to test accounts until every required test passes.

- Two independent accounts on at least two independent browser profiles/devices can establish a verified session and exchange messages.
- D1 rows, Worker request/response bodies, logs, notification payloads and Blogger objects contain no plaintext, attachment keys or private keys.
- Tampered ciphertext, malformed envelope, replayed envelope, revoked device and mismatched identity fail closed.
- One-time prekeys cannot be consumed twice under concurrent requests.
- Device restart preserves session state without exporting private keys to the server.
- Device addition, identity change, revocation and loss/recovery are exercised.
- Image and video attachments upload to Blogger as ciphertext and are readable only after recipient-side decryption.
- A recipient can retrieve and decrypt an attachment after a reload and from a second authorized device.
- Public Testagram image/video uploads, public Blogger publishing, feed rendering and current media-library behavior continue to pass unchanged.
- Browser XSS/CSP, dependency pinning, build integrity, offline/partial upload, quota, memory and network interruption cases are tested.
- No production E2EE claim before an independent cryptographic review and a two-device acceptance report.

## 8. Immediate implementation sequence

1. Complete SDK source/license/dependency and browser-storage spike; select or reject the candidate explicitly.
2. Add versioned device/prekey/envelope schema and migration only after the storage contract is known.
3. Implement client key lifecycle and device verification behind a test-only feature flag.
4. Implement ciphertext-only Worker APIs and remove plaintext APIs only after client and migration compatibility is ready.
5. Implement the separate Blogger encrypted attachment path with ciphertext-aware verification and no public-media regression.
6. Run two-device, tamper, replay, attachment, legacy-compatibility and production-like acceptance tests.
7. Enable gradually only after security review.

**Non-negotiable:** until these steps pass, Testagram direct messages remain server-decryptable and must not be advertised as E2EE.
