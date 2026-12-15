-- Existing Blogger OAuth grants predate strict Testagram-to-Blogger account matching.
-- Require a fresh server-verified OAuth callback before legacy grants can be used.
ALTER TABLE blogger_onboarding ADD COLUMN google_identity_verified_at TEXT;
