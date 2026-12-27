-- Additive repair for the missing Blogger Google identity binding columns.
-- Existing Blogger grants and member records are deliberately not backfilled or changed.
-- Legacy grants remain unbound until a fresh verified Blogger OAuth callback writes these fields.
ALTER TABLE blogger_onboarding ADD COLUMN google_sub TEXT;
ALTER TABLE blogger_onboarding ADD COLUMN google_email TEXT;
