-- Bind legacy Mail2Blogger refresh grants to the exact verified Google account.
-- Old grants cannot be safely reused until the member reconnects with their Testagram/Blogger account.
ALTER TABLE blogger_mail_credentials ADD COLUMN google_sub TEXT;
ALTER TABLE blogger_mail_credentials ADD COLUMN google_email TEXT;
