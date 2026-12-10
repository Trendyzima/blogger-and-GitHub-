-- Public device keys only. Private ECDH keys remain non-extractable in the device vault.
CREATE TABLE IF NOT EXISTS testagram_media_devices (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  public_key_jwk TEXT NOT NULL,
  key_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, device_id)
);
CREATE INDEX IF NOT EXISTS idx_testagram_media_devices_user_status
  ON testagram_media_devices(user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_testagram_media_devices_status_id
  ON testagram_media_devices(status, id);
