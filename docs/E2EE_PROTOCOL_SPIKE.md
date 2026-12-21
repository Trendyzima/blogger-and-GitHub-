# Testagram direct-message E2EE protocol spike

**Status: experimental client-side cryptographic core; not production E2EE.**
**Runtime owner:** `Trendyzima/blogger-and-GitHub-`.
**Clients:** web application and `Trendyzima/testagram-flutter-client-`.

## Decision for the first interoperable prototype

Use the Apache-2.0 `vodozemac 0.12.0` Rust implementation of Matrix Olm for 1:1 per-device sessions. The first spike is pinned exactly in `e2ee-core/Cargo.toml`.

Why this candidate:
- It is a pure-Rust implementation of Olm's Double Ratchet and has a high-level 1:1 session API.
- Olm uses an asynchronous triple-Diffie-Hellman prekey handshake followed by a Double Ratchet session.
- The project reports one Least Authority audit with no significant findings. That audit is historical and does not audit Testagram's wrapper, storage, UI, or deployment.
- Its repository is Apache-2.0, avoiding the AGPL licensing constraint found in the Signal-maintained `@signalapp/libsignal-client` package.
- The same Rust core can be compiled into a browser WASM binding and an Android native binding, avoiding two independent implementations of ratchet state.

This is **not Signal wire compatibility**. The profile is Testagram's use of Matrix Olm/vodozemac. The first version is classical cryptography (Ed25519 + Curve25519 3DH + Olm Double Ratchet); it is not post-quantum and must not be advertised as PQ-secure. Group messaging is out of scope.

## Fusion method / key hierarchy

1. Each device creates an Ed25519 signing identity and Curve25519 agreement identity locally.
2. The device generates one-time Curve25519 prekeys and a fallback prekey. The device signs a canonical, domain-separated binding of device ID, key purpose, key ID, and public key. A separate identity-binding signature binds its Ed25519 and Curve25519 public identities.
3. The sender fetches a recipient device's signed public bundle and one-time prekey claim. The client verifies all signatures and the expected protocol version before session creation.
4. Olm's 3DH establishes the initial shared secret. Olm's Double Ratchet derives fresh message keys as communication advances.
5. Every recipient device receives its own independent Olm session and ciphertext envelope. The server routes envelopes but never receives plaintext or private session keys.
6. Contact identity still needs an out-of-band authenticated verification ceremony (SAS/safety-number). A valid bundle signature alone does not prove the account belongs to the human the user expects.

This combines public-key agreement for asynchronous setup with symmetric ratcheted message encryption. Do not add a second home-made AES layer around Olm messages; it adds complexity without improving the protocol's security properties.

## Server contract

The Main Worker may retain account authentication, sender/recipient authorization, block checks, rate limits, routing, delivery/read metadata and public-key/prekey directory operations.

The server may store:
- Public Ed25519 and Curve25519 identity keys.
- Signed public one-time/fallback prekeys and their lifecycle metadata.
- Versioned ciphertext envelopes and opaque routing identifiers.
- Delivery/read timestamps and minimal non-content metadata.

The server must never receive or store:
- Plaintext message bodies or plaintext attachment bytes.
- Private identity, signing, agreement, one-time-prekey or ratchet keys.
- A shared message-encryption master secret.
- A server-wrapped copy of a private key that permits server recovery.

The one-time-prekey claim must be atomic and single-use. Device revocation must block future bundle/prekey retrieval and message delivery to that device. Revocation cannot erase plaintext or keys already downloaded by a revoked device.

## Client storage

The current Rust spike keeps account and session state in memory and intentionally has no serialization/export method.

Before integration:
- Browser: store encrypted account/session state in IndexedDB. Generate a random local wrapping key through WebCrypto as a non-extractable CryptoKey and wrap serialized protocol state using AES-GCM with a fresh random nonce per write. The key must not be sent to Main or derived from Worker/application secrets. Enforce one writer per account/device across tabs (e.g. Web Locks plus versioned compare-and-swap) to prevent ratchet rollback/forking.
- Android: use Android Keystore-backed key material via `flutter_secure_storage`/platform APIs. Do not place plaintext pickles in ordinary preferences, logs, crash reports or backups. A storage wrapper must use unique random nonces and authenticated metadata.
- Device loss/recovery: decide explicitly whether recovery is unsupported, user-exported, or device-to-device transfer. No silent server recovery key.

Do not use deterministic legacy pickle-key encryption as a substitute for a fresh-nonce authenticated local storage envelope.

## Integration plan

1. Keep the committed Cargo.lock pinned and reviewed; enforce locked builds and complete dependency/license/SBOM review.
2. Add WASM bindings for web and a Flutter Rust Bridge/native Android binding for Flutter, both wrapping the exact same Rust core.
3. Implement local encrypted persistence and a single-writer session-state coordinator on both platforms.
4. Implement Main device enrollment, verification challenges, public bundle publication, signed-prekey rotation, atomic one-time-prekey claims, revocation and ciphertext-only message endpoints. Derive account identity from the existing authenticated session; never trust caller-supplied owner IDs.
5. Remove the current legacy GET/decrypt path only after explicit legacy migration/retention behavior is approved and the new clients can read/write E2EE envelopes. Keep legacy history clearly marked; do not relabel old messages.
6. Add cross-platform conformance vectors and two-account/multi-device integration tests, then obtain independent cryptographic review.
7. Enable the composer only after all acceptance gates pass. Until then, the Main API returns `503 E2EE_NOT_READY`.

## Explicit non-goals

- No changes to authentication, OAuth, Blogger ownership, Blogger publishing, public video, federation or DNS.
- No private-message content or keys in Blogger, public media URLs, notifications or federation.
- No server-side encryption key for direct messages.
- No claim of post-quantum protection, group encryption, encrypted attachments, or production deployment in this spike.
