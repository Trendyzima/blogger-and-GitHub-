-- Remember which Google identity owns the connected Blogger authorization.
-- Existing connections used the Testagram Google identity before account selection was exposed.
ALTER TABLE blogger_onboarding ADD COLUMN google_sub TEXT;
ALTER TABLE blogger_onboarding ADD COLUMN google_email TEXT;

UPDATE blogger_onboarding
SET google_sub=(SELECT google_sub FROM users WHERE users.id=blogger_onboarding.user_id),
    google_email=(SELECT email FROM users WHERE users.id=blogger_onboarding.user_id)
WHERE EXISTS(SELECT 1 FROM oauth_credentials WHERE oauth_credentials.user_id=blogger_onboarding.user_id);
