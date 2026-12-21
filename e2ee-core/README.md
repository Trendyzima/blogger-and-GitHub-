# Testagram E2EE core (experimental)

This crate is an isolated client-side cryptographic spike using the pinned
`vodozemac 0.12.0` Olm implementation.

## Cryptographic composition

- Ed25519 device identity key signs the device's Curve25519 identity and its
  prekey records.
- Curve25519 triple-Diffie-Hellman establishes an asynchronous 1:1 session.
- Olm's Double Ratchet derives message keys and encrypts each message.
- Each recipient device receives its own independent session and ciphertext.
- The Main Worker is intended to route ciphertext envelopes only.

This is not Signal wire compatibility. It is the Matrix Olm profile implemented
by vodozemac. Olm 3DH is not post-quantum. Group messaging is not implemented.

## Strict boundaries

- Private keys and live session state remain in the client process.
- No server-side message key, shared master secret, D1 key material, or Worker
  secret is used by this crate.
- Public bundles contain only public identity and prekey material.
- The app must use an OS-backed secure store on Android and a carefully
  designed browser-local encrypted state store on web before persisting account
  or session state. This crate does not yet implement persistence or FFI.
- The account's one-time keys must be marked published only after Main confirms
  durable storage. The server must claim one-time prekeys atomically.
- A bundle signature proves possession of the device signing key; it does not
  by itself prove that a contact is the person the user expects. A separate
  authenticated safety-number/SAS verification ceremony is required.
- Do not enable the live composer or claim production E2EE from this spike.

## Verification

Run `cargo test --manifest-path e2ee-core/Cargo.toml --locked`.

The tests exercise device bundle signatures, identity binding, first-message
prekey session establishment, bidirectional ratcheting, tampering, protocol
downgrade rejection and wrong-identity rejection.

## Remaining production work

1. Independent review of the pinned vodozemac release and this adapter.
2. Browser WASM and Flutter Android FFI bindings over this same core.
3. Device-local encrypted persistence, single-writer session-state locking,
   backup/recovery design and device revocation.
4. Main API/D1 device registry, signed-prekey publication and atomic one-time
   prekey claim, plus ciphertext-only send/list/realtime routes.
5. End-to-end web/Android acceptance with two accounts and multiple devices.
6. Remove the legacy plaintext API only after migration and the secure client
   rollout are proven; do not silently downgrade.

Until all gates pass, this remains an experimental core and production
messaging stays fail-closed.
