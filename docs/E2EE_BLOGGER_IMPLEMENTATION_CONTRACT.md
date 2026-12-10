# Testagram E2EE and Blogger-backed private attachments

**Status:** E2EE architecture proposal; not a claim of deployed E2EE or approved Blogger encrypted-object storage  
**Repository:** `Trendyzima/blogger-and-GitHub-`  
**Scope:** Direct messages and private-message attachments only. Public post media follows the separate Blogger-native ingestion contract in [BLOGGER_MEDIA_BRIDGE.md](./BLOGGER_MEDIA_BRIDGE.md).

## 1. Current-state evidence

The current direct-message implementation is server-decryptable:

- `worker/index.ts` derives the `dm-message-encryption` key from `APP_CRYPTO_SECRET || BLOGGER_CLIENT_SECRET`.
- `POST /api/messages` receives `{toUserId, body}` in plaintext, calls `encryptMessage(body, env)`, and stores the result in `direct_messages.body`.
- Both conversation and inbox GET handlers call `decryptMessage` before returning message bodies.
- `src/main.tsx` sends plaintext JSON to `POST /api/messages`, polls inbox and thread endpoints, and renders returned message text.
- `direct_messages` stores sender, recipient, body, timestamps and read state. It has no device identity, prekey, session, ciphertext-version or attachment-key model.

This is application-level encryption at rest, **not end-to-end encryption**. Existing records must remain labelled legacy/server-encrypted. Do not claim historical messages were E2EE.

The public Blogger media contract is separate and must be preserved:

- Blogger's native editor is the supported binary-ingestion path for images and videos.
- Blogger API v3 `posts.insert` is documented as accepting a JSON Blogger Post resource; it does not document a binary media-upload operation.
- Testagram's `POST /api/media/upload` route is disabled (HTTP 410); the legacy `POST /api/upload` route returns HTTP 501. Neither route may be represented as a working upload path.
- `POST /api/media/draft-sync` reads a saved Blogger post, discovers its Blogger-hosted media references, verifies supported direct image/video URLs and recognized native video embeds, and registers references in `media_assets`. It does not upload or copy bytes.
- Public media assets retain the existing Blogger URL verification/delivery behavior. Do not route ciphertext through normal image/video verification or claim Blogger encrypted-object support.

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

## 4A. Blogger API capability boundary

Google's documented `posts.insert` method accepts a Blogger `Post` resource. Its reference does not document a binary media-upload operation or declare a method-specific media-upload capability. Generic upload setters in generated client libraries are not proof that this Blogger method accepts arbitrary binary parts.

Blogger's native editor does support uploading images and videos. That UI capability is distinct from the Blogger API v3 post-insert contract. Blogger also documents that uploaded images may be compressed/optimized and that original-quality storage is not currently available. See Google's [posts.insert reference](https://developers.google.com/blogger/docs/3.0/reference/posts/insert), [Posts resource](https://developers.google.com/blogger/docs/3.0/reference/posts), [API guide](https://developers.google.com/blogger/docs/3.0/using), and [Blogger media help](https://support.google.com/blogger/answer/41641).

**Decision:** Do not assume Blogger is a generic encrypted-object store. Do not implement or enable a multipart ciphertext upload path merely because a generic client library exposes upload-related setters. Do not alter normal image/video signature checks to admit ciphertext. Public media must use Blogger's native editor and the Testagram draft-sync/import flow described in `docs/BLOGGER_MEDIA_BRIDGE.md`.

A separate non-production experiment may be proposed later if the product owner explicitly wants to test whether undocumented behavior happens to accept opaque bytes. Such a result would be experimental evidence only—not a documented Google guarantee—and must include exact byte/digest readback, delayed retrieval, object lifecycle, and video playback tests. Until separately approved and proven, Blogger encrypted-binary compatibility is **not supported / not established**.

## 5. Private encrypted attachment storage decision

**Deferred. Blogger is not currently approved as the binary store for encrypted private-message attachments.**

The cryptographic design must remain storage-agnostic. Before implementing an attachment transport, select a storage mechanism whose documented contract supports opaque binary objects, exact byte preservation, bounded retrieval, lifecycle/deletion semantics, and the access-control model required by the E2EE protocol. Do not write a Blogger-specific adapter or claim that Blogger stores encrypted attachments until its capability is established and the product owner approves that architecture.

Any future attachment implementation must still satisfy all of the following:

- Encrypt on the sender device before any network request; never send plaintext or attachment keys to the Worker or storage provider.
- Use a reviewed, versioned authenticated attachment format; do not invent a bespoke cryptographic container.
- Deliver attachment keys only inside authenticated recipient-device E2EE envelopes.
- Store only ciphertext and non-sensitive routing/integrity metadata server-side.
- Verify exact ciphertext length and digest on retrieval; reject truncation, substitution, replay, and malformed chunks.
- Keep private attachments out of public Blogger posts, feeds, notifications, and ordinary public media tables.
- Treat deletion as best-effort cleanup, not cryptographic revocation; recipients may retain downloaded plaintext.
- Prove Android low-memory, interrupted transfer, reload, multi-device, revocation, and playback behavior before increasing limits.

Blogger-native video embeds are normal Blogger media presentation, not encrypted media transport. They cannot decrypt E2EE ciphertext and must not be used as a substitute for an encrypted attachment object.

## 6. Proposed API/data boundaries (not yet implemented)

Suggested endpoint families:

- `POST /api/dm/devices`: register device and public identity material.
- `GET /api/dm/prekeys/:userId`: fetch recipient device bundles.
- `POST /api/dm/prekeys/consume`: atomically consume one-time public prekeys.
- `POST /api/dm/devices/:deviceId/revoke`: revoke a device and invalidate future delivery.
- `POST /api/dm/envelopes`: accept ciphertext-only envelopes.
- `GET /api/dm/envelopes`: retrieve ciphertext-only envelopes for authorized devices.
- A future `POST /api/dm/attachments` endpoint may accept ciphertext-only bytes only after an approved storage backend and its documented binary contract are selected; do not assume Blogger.
- `GET /api/dm/attachments/:id`: authorize and stream/download the stored ciphertext.

Suggested D1 entities (final schema depends on selected SDK's audited storage contract):

- `dm_devices`: user/device IDs, public identity key, device status, protocol profile/version, created/revoked timestamps.
- `dm_signed_prekeys`: device ID, public key, signature, key ID, expiry/rotation state.
- `dm_one_time_prekeys` and post-quantum prekey records: public material, unique IDs, consumed state.
- `dm_envelopes`: sender/recipient device IDs, ciphertext, protocol/message version, delivery/read state and opaque timestamps.
- `dm_encrypted_attachments`: owner, approved storage reference, ciphertext size, upload state, idempotency key, encrypted-container version; no plaintext filename or MIME metadata. Do not add a Blogger reference unless Blogger storage is separately approved and proven.

Do not create schema based on guessed SDK internals. Confirm the SDK's storage adapter interfaces and transaction requirements first.

## 7. Acceptance criteria

A feature flag may expose E2EE only to test accounts until every required test passes.

- Two independent accounts on at least two independent browser profiles/devices can establish a verified session and exchange messages.
- D1 rows, Worker request/response bodies, logs, notification payloads and Blogger objects contain no plaintext, attachment keys or private keys.
- Tampered ciphertext, malformed envelope, replayed envelope, revoked device and mismatched identity fail closed.
- One-time prekeys cannot be consumed twice under concurrent requests.
- Device restart preserves session state without exporting private keys to the server.
- Device addition, identity change, revocation and loss/recovery are exercised.
- Image and video attachments upload only to a separately approved storage backend as ciphertext and are readable only after recipient-side decryption; Blogger is not assumed to provide this capability.
- A recipient can retrieve and decrypt an attachment after a reload and from a second authorized device.
- Public Testagram image/video uploads, public Blogger publishing, feed rendering and current media-library behavior continue to pass unchanged.
- Browser XSS/CSP, dependency pinning, build integrity, offline/partial upload, quota, memory and network interruption cases are tested.
- No production E2EE claim before an independent cryptographic review and a two-device acceptance report.

## 8. Immediate implementation sequence

1. Complete SDK source/license/dependency and browser-storage spike; select or reject the candidate explicitly.
2. Add versioned device/prekey/envelope schema and migration only after the storage contract is known.
3. Implement client key lifecycle and device verification behind a test-only feature flag.
4. Implement ciphertext-only Worker APIs and remove plaintext APIs only after client and migration compatibility is ready.
5. Defer attachment transport until an approved storage backend with documented opaque-binary semantics is selected; do not force Blogger into this role.
6. Run two-device, tamper, replay, attachment, legacy-compatibility and production-like acceptance tests.
7. Enable gradually only after security review.

**Non-negotiable:** until these steps pass, Testagram direct messages remain server-decryptable and must not be advertised as E2EE.
