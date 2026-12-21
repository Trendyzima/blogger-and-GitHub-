//! Experimental Testagram client-side E2EE protocol core.
//!
//! This crate wraps vodozemac Olm sessions. It deliberately has no network,
//! database, Worker, Blogger, or server-secret integration. Callers must keep
//! each DeviceAccount and Session on the user's device and must not serialize
//! their private state to server storage.
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use thiserror::Error;
use vodozemac::{
    Curve25519PublicKey, Ed25519PublicKey, Ed25519Signature, base64_decode, base64_encode,
    olm::{Account, OlmMessage, PreKeyMessage, Session, SessionConfig},
};

pub const PROTOCOL_VERSION: &str = "testagram-olm-v1";
const SIGNING_CONTEXT: &str = "TESTAGRAM-E2EE-KEY-V1";
const MAX_ENVELOPE_B64_LEN: usize = 64 * 1024;
const MAX_PLAINTEXT_LEN: usize = 16 * 1024;

fn valid_device_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

#[derive(Debug, Error)]
pub enum E2eeError {
    #[error("unsupported E2EE protocol version")]
    UnsupportedProtocol,
    #[error("invalid public device bundle")]
    InvalidBundle,
    #[error("invalid or malformed encrypted message envelope")]
    InvalidEnvelope,
    #[error("cryptographic operation failed: {0}")]
    Crypto(String),
    #[error("message plaintext is not valid UTF-8")]
    InvalidUtf8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SignedPreKey {
    pub key_id: String,
    pub public_key: String,
    pub signature: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PublicDeviceBundle {
    pub protocol: String,
    pub device_id: String,
    pub identity_signing_key: String,
    pub identity_curve25519_key: String,
    pub identity_signature: String,
    pub fallback_key: SignedPreKey,
    pub one_time_prekeys: Vec<SignedPreKey>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CiphertextEnvelope {
    pub protocol: String,
    pub message_type: u8,
    pub ciphertext: String,
}

pub struct DeviceAccount {
    account: Account,
    pending_bundle: Option<PublicDeviceBundle>,
}

pub struct OlmSession {
    session: Session,
}

fn identity_binding_bytes(device_id: &str, signing_key: &str, curve25519_key: &str) -> Vec<u8> {
    format!("{SIGNING_CONTEXT}\n{PROTOCOL_VERSION}\n{device_id}\nidentity\n{signing_key}\n{curve25519_key}").into_bytes()
}

fn signed_key_bytes(device_id: &str, purpose: &str, key_id: &str, public_key: &str) -> Vec<u8> {
    format!("{SIGNING_CONTEXT}\n{PROTOCOL_VERSION}\n{device_id}\n{purpose}\n{key_id}\n{public_key}")
        .into_bytes()
}

impl DeviceAccount {
    /// Generate a new device identity and local-only private key material.
    pub fn new() -> Self {
        Self {
            account: Account::new(),
            pending_bundle: None,
        }
    }

    /// Return public identity/prekey material. No private key is returned.
    /// The caller must publish this bundle, then call mark_bundle_published
    /// only after the server confirms durable storage.
    pub fn generate_public_bundle(
        &mut self,
        device_id: &str,
        one_time_prekey_count: usize,
    ) -> Result<PublicDeviceBundle, E2eeError> {
        if !valid_device_id(device_id) || one_time_prekey_count == 0 || one_time_prekey_count > 50 {
            return Err(E2eeError::InvalidBundle);
        }
        if let Some(pending) = &self.pending_bundle {
            return if pending.device_id == device_id {
                Ok(pending.clone())
            } else {
                Err(E2eeError::InvalidBundle)
            };
        }

        self.account.generate_one_time_keys(one_time_prekey_count);
        self.account.generate_fallback_key();

        let identity_signing_key = self.account.ed25519_key().to_base64();
        let identity_curve25519_key = self.account.curve25519_key().to_base64();
        let identity_signature = self
            .account
            .sign(identity_binding_bytes(
                device_id,
                &identity_signing_key,
                &identity_curve25519_key,
            ))
            .to_base64();

        let fallback = self
            .account
            .fallback_key()
            .into_iter()
            .next()
            .ok_or(E2eeError::InvalidBundle)?;
        let fallback_key_id = fallback.0.to_base64();
        let fallback_public_key = fallback.1.to_base64();
        let fallback_signature = self
            .account
            .sign(signed_key_bytes(
                device_id,
                "fallback",
                &fallback_key_id,
                &fallback_public_key,
            ))
            .to_base64();

        let mut keys: Vec<_> = self.account.one_time_keys().into_iter().collect();
        keys.sort_by_key(|(id, _)| id.to_base64());
        let one_time_prekeys = keys
            .into_iter()
            .map(|(id, key)| {
                let key_id = id.to_base64();
                let public_key = key.to_base64();
                let signature = self
                    .account
                    .sign(signed_key_bytes(
                        device_id,
                        "one-time",
                        &key_id,
                        &public_key,
                    ))
                    .to_base64();
                SignedPreKey {
                    key_id,
                    public_key,
                    signature,
                }
            })
            .collect();

        let bundle = PublicDeviceBundle {
            protocol: PROTOCOL_VERSION.to_owned(),
            device_id: device_id.to_owned(),
            identity_signing_key,
            identity_curve25519_key,
            identity_signature,
            fallback_key: SignedPreKey {
                key_id: fallback_key_id,
                public_key: fallback_public_key,
                signature: fallback_signature,
            },
            one_time_prekeys,
        };
        self.pending_bundle = Some(bundle.clone());
        Ok(bundle)
    }

    /// Call only after the public bundle has been durably accepted by Main.
    pub fn mark_bundle_published(&mut self) {
        self.account.mark_keys_as_published();
        self.pending_bundle = None;
    }

    /// Create an outbound Olm session for one recipient device using a
    /// verified, server-claimed one-time prekey.
    pub fn begin_session(
        &self,
        bundle: &PublicDeviceBundle,
        claimed_prekey: &SignedPreKey,
        first_plaintext: &[u8],
    ) -> Result<(OlmSession, CiphertextEnvelope), E2eeError> {
        verify_public_bundle(bundle)?;
        if first_plaintext.is_empty() || first_plaintext.len() > MAX_PLAINTEXT_LEN {
            return Err(E2eeError::InvalidEnvelope);
        }
        if !bundle.one_time_prekeys.iter().any(|k| k == claimed_prekey) {
            return Err(E2eeError::InvalidBundle);
        }
        let recipient_identity = Curve25519PublicKey::from_base64(&bundle.identity_curve25519_key)
            .map_err(|e| E2eeError::Crypto(e.to_string()))?;
        let recipient_prekey = Curve25519PublicKey::from_base64(&claimed_prekey.public_key)
            .map_err(|e| E2eeError::Crypto(e.to_string()))?;
        let mut session = self
            .account
            .create_outbound_session(
                SessionConfig::version_1(),
                recipient_identity,
                recipient_prekey,
            )
            .map_err(|e| E2eeError::Crypto(e.to_string()))?;
        let envelope = encode_message(
            session
                .encrypt(first_plaintext)
                .map_err(|e| E2eeError::Crypto(e.to_string()))?,
        );
        Ok((OlmSession { session }, envelope))
    }
}

impl Default for DeviceAccount {
    fn default() -> Self {
        Self::new()
    }
}

impl OlmSession {
    /// Encrypt locally. The returned envelope contains ciphertext only.
    pub fn encrypt(&mut self, plaintext: &[u8]) -> Result<CiphertextEnvelope, E2eeError> {
        if plaintext.is_empty() || plaintext.len() > MAX_PLAINTEXT_LEN {
            return Err(E2eeError::InvalidEnvelope);
        }
        let message = self
            .session
            .encrypt(plaintext)
            .map_err(|e| E2eeError::Crypto(e.to_string()))?;
        Ok(encode_message(message))
    }

    /// Decrypt a normal or pre-key Olm message using this local session.
    pub fn decrypt(&mut self, envelope: &CiphertextEnvelope) -> Result<Vec<u8>, E2eeError> {
        let message = decode_message(envelope)?;
        self.session
            .decrypt(&message)
            .map_err(|e| E2eeError::Crypto(e.to_string()))
    }

    /// Stable identifier for local session lookup; never a decryption key.
    pub fn session_id(&self) -> String {
        self.session.session_id()
    }
}

/// Establish the receiving device's inbound session from an initial pre-key
/// message. The resulting plaintext is returned only to the calling device.
pub fn receive_prekey(
    account: &mut DeviceAccount,
    sender_identity_curve25519_key: &str,
    envelope: &CiphertextEnvelope,
) -> Result<(OlmSession, Vec<u8>), E2eeError> {
    if envelope.protocol != PROTOCOL_VERSION
        || envelope.message_type != 0
        || envelope.ciphertext.len() > MAX_ENVELOPE_B64_LEN
        || sender_identity_curve25519_key.len() > 64
    {
        return Err(E2eeError::InvalidEnvelope);
    }
    let sender_identity = Curve25519PublicKey::from_base64(sender_identity_curve25519_key)
        .map_err(|e| E2eeError::Crypto(e.to_string()))?;
    let bytes = base64_decode(&envelope.ciphertext).map_err(|_| E2eeError::InvalidEnvelope)?;
    let prekey = PreKeyMessage::from_bytes(&bytes).map_err(|_| E2eeError::InvalidEnvelope)?;
    let result = account
        .account
        .create_inbound_session(SessionConfig::version_1(), sender_identity, &prekey)
        .map_err(|e| E2eeError::Crypto(e.to_string()))?;
    Ok((
        OlmSession {
            session: result.session,
        },
        result.plaintext,
    ))
}

pub fn verify_public_bundle(bundle: &PublicDeviceBundle) -> Result<(), E2eeError> {
    if bundle.protocol != PROTOCOL_VERSION {
        return Err(E2eeError::UnsupportedProtocol);
    }
    if !valid_device_id(&bundle.device_id)
        || bundle.identity_signing_key.len() > 64
        || bundle.identity_curve25519_key.len() > 64
        || bundle.identity_signature.len() > 128
        || bundle.one_time_prekeys.is_empty()
        || bundle.one_time_prekeys.len() > 50
    {
        return Err(E2eeError::InvalidBundle);
    }

    let signing_key = Ed25519PublicKey::from_base64(&bundle.identity_signing_key)
        .map_err(|_| E2eeError::InvalidBundle)?;
    Curve25519PublicKey::from_base64(&bundle.identity_curve25519_key)
        .map_err(|_| E2eeError::InvalidBundle)?;
    let identity_signature = Ed25519Signature::from_base64(&bundle.identity_signature)
        .map_err(|_| E2eeError::InvalidBundle)?;
    signing_key
        .verify(
            &identity_binding_bytes(
                &bundle.device_id,
                &bundle.identity_signing_key,
                &bundle.identity_curve25519_key,
            ),
            &identity_signature,
        )
        .map_err(|_| E2eeError::InvalidBundle)?;

    if bundle.fallback_key.key_id.is_empty()
        || bundle.fallback_key.key_id.len() > 32
        || bundle.fallback_key.public_key.len() > 64
        || bundle.fallback_key.signature.len() > 128
    {
        return Err(E2eeError::InvalidBundle);
    }
    let mut one_time_ids = HashSet::new();
    let mut public_keys = HashSet::new();
    for (purpose, key) in std::iter::once(("fallback", &bundle.fallback_key))
        .chain(bundle.one_time_prekeys.iter().map(|key| ("one-time", key)))
    {
        if key.key_id.is_empty()
            || key.key_id.len() > 32
            || key.public_key.len() > 64
            || key.signature.len() > 128
            || !public_keys.insert(key.public_key.clone())
        {
            return Err(E2eeError::InvalidBundle);
        }
        Curve25519PublicKey::from_base64(&key.public_key).map_err(|_| E2eeError::InvalidBundle)?;
        let signature =
            Ed25519Signature::from_base64(&key.signature).map_err(|_| E2eeError::InvalidBundle)?;
        signing_key
            .verify(
                &signed_key_bytes(&bundle.device_id, purpose, &key.key_id, &key.public_key),
                &signature,
            )
            .map_err(|_| E2eeError::InvalidBundle)?;
        if purpose == "one-time"
            && (key.key_id.is_empty() || !one_time_ids.insert(key.key_id.clone()))
        {
            return Err(E2eeError::InvalidBundle);
        }
    }
    Ok(())
}

fn encode_message(message: OlmMessage) -> CiphertextEnvelope {
    let (message_type, bytes) = message.to_parts();
    CiphertextEnvelope {
        protocol: PROTOCOL_VERSION.to_owned(),
        message_type: message_type as u8,
        ciphertext: base64_encode(bytes),
    }
}

fn decode_message(envelope: &CiphertextEnvelope) -> Result<OlmMessage, E2eeError> {
    if envelope.protocol != PROTOCOL_VERSION
        || envelope.message_type > 1
        || envelope.ciphertext.is_empty()
        || envelope.ciphertext.len() > MAX_ENVELOPE_B64_LEN
    {
        return Err(E2eeError::InvalidEnvelope);
    }
    let bytes = base64_decode(&envelope.ciphertext).map_err(|_| E2eeError::InvalidEnvelope)?;
    OlmMessage::from_parts(envelope.message_type as usize, &bytes)
        .map_err(|_| E2eeError::InvalidEnvelope)
}

pub fn decrypt_utf8(
    session: &mut OlmSession,
    envelope: &CiphertextEnvelope,
) -> Result<String, E2eeError> {
    let plaintext = session.decrypt(envelope)?;
    String::from_utf8(plaintext).map_err(|_| E2eeError::InvalidUtf8)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_devices_establish_and_ratchet_without_server_plaintext() {
        let mut alice = DeviceAccount::new();
        let mut bob = DeviceAccount::new();
        let alice_bundle = alice.generate_public_bundle("alice-device-1", 8).unwrap();
        let bob_bundle = bob.generate_public_bundle("bob-device-1", 8).unwrap();
        verify_public_bundle(&alice_bundle).unwrap();
        verify_public_bundle(&bob_bundle).unwrap();

        let selected = bob_bundle.one_time_prekeys.first().unwrap().clone();
        let (mut alice_session, first_envelope) = alice
            .begin_session(&bob_bundle, &selected, b"hello from alice")
            .unwrap();
        assert_eq!(first_envelope.message_type, 0);
        assert!(!first_envelope.ciphertext.contains("hello from alice"));

        bob.mark_bundle_published();
        let (mut bob_session, first_plaintext) = receive_prekey(
            &mut bob,
            &alice_bundle.identity_curve25519_key,
            &first_envelope,
        )
        .unwrap();
        assert_eq!(first_plaintext, b"hello from alice");

        let reply = bob_session.encrypt(b"hello from bob").unwrap();
        assert_eq!(reply.message_type, 1);
        assert_eq!(alice_session.decrypt(&reply).unwrap(), b"hello from bob");

        let next = alice_session.encrypt(b"ratcheted follow-up").unwrap();
        assert_eq!(bob_session.decrypt(&next).unwrap(), b"ratcheted follow-up");
    }

    #[test]
    fn malformed_device_ids_and_oversized_payloads_are_rejected() {
        let mut account = DeviceAccount::new();
        assert!(account.generate_public_bundle("device\nforged", 2).is_err());
        assert!(account.generate_public_bundle("valid-device", 2).is_ok());

        let sender = DeviceAccount::new();
        let mut recipient = DeviceAccount::new();
        let bundle = recipient
            .generate_public_bundle("recipient-device", 2)
            .unwrap();
        let selected = bundle.one_time_prekeys[0].clone();
        let (mut session, _) = sender.begin_session(&bundle, &selected, b"init").unwrap();
        assert!(session.encrypt(&[0u8; MAX_PLAINTEXT_LEN + 1]).is_err());
    }

    #[test]
    fn signed_prekey_tampering_is_rejected() {
        let mut account = DeviceAccount::new();
        let mut bundle = account.generate_public_bundle("device-1", 2).unwrap();
        bundle.one_time_prekeys[0].public_key = bundle.fallback_key.public_key.clone();
        assert!(verify_public_bundle(&bundle).is_err());
    }

    #[test]
    fn device_id_and_identity_key_binding_are_verified() {
        let mut account = DeviceAccount::new();
        let mut bundle = account.generate_public_bundle("device-1", 2).unwrap();
        bundle.device_id = "device-2".to_owned();
        assert!(verify_public_bundle(&bundle).is_err());

        let mut bundle = account.generate_public_bundle("device-1", 2).unwrap();
        let other_device = DeviceAccount::new();
        bundle.identity_curve25519_key = other_device.account.curve25519_key().to_base64();
        assert!(verify_public_bundle(&bundle).is_err());
    }

    #[test]
    fn ciphertext_tampering_and_protocol_downgrade_are_rejected() {
        let mut alice = DeviceAccount::new();
        let mut bob = DeviceAccount::new();
        let alice_bundle = alice.generate_public_bundle("alice-device", 2).unwrap();
        let bob_bundle = bob.generate_public_bundle("bob-device", 2).unwrap();
        let selected = bob_bundle.one_time_prekeys[0].clone();
        let (alice_session, envelope) = alice
            .begin_session(&bob_bundle, &selected, b"authenticated payload")
            .unwrap();

        let mut altered = envelope.clone();
        altered.protocol = "testagram-legacy-v0".to_owned();
        assert!(decode_message(&altered).is_err());

        let mut altered = envelope.clone();
        altered.ciphertext.push('A');
        let (mut bob_session, _) =
            receive_prekey(&mut bob, &alice_bundle.identity_curve25519_key, &envelope).unwrap();
        assert!(bob_session.decrypt(&altered).is_err());
        assert!(alice_session.session_id().len() > 10);
    }

    #[test]
    fn wrong_sender_identity_is_rejected() {
        let mut alice = DeviceAccount::new();
        let mut bob = DeviceAccount::new();
        let mallory = DeviceAccount::new();
        let alice_bundle = alice.generate_public_bundle("alice-device", 2).unwrap();
        let bob_bundle = bob.generate_public_bundle("bob-device", 2).unwrap();
        let selected = bob_bundle.one_time_prekeys[0].clone();
        let (_, envelope) = alice
            .begin_session(&bob_bundle, &selected, b"hello")
            .unwrap();
        assert!(
            receive_prekey(
                &mut bob,
                &mallory.account.curve25519_key().to_base64(),
                &envelope
            )
            .is_err()
        );
        assert_eq!(alice_bundle.protocol, PROTOCOL_VERSION);
    }
}
