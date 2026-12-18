import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSameVerifiedGoogleIdentity } from "../worker/blogger-identity.ts";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/BloggerConnectionSettings.tsx", import.meta.url), "utf8");
const mailSettings = readFileSync(new URL("../src/BloggerMail2BloggerSettings.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261215_blogger_google_identity_reverification.sql", import.meta.url), "utf8");
const mailMigration = readFileSync(new URL("../worker/migrations/20261215_blogger_mail_google_identity.sql", import.meta.url), "utf8");
const deployWorkflow = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");

const testagram = { sub: "google-sub-123", email: "creator@example.com", emailVerified: 1 };
const blogger = { sub: "google-sub-123", email: "CREATOR@example.com ", emailVerified: "true" };

test("same verified Google account and email are accepted case-insensitively", () => {
  assert.equal(isSameVerifiedGoogleIdentity(testagram, blogger), true);
});

test("a different Google account is rejected even if its email string matches", () => {
  assert.equal(isSameVerifiedGoogleIdentity(testagram, { ...blogger, sub: "different-google-sub" }), false);
});

test("a different Blogger email is rejected even if Google subject matches", () => {
  assert.equal(isSameVerifiedGoogleIdentity(testagram, { ...blogger, email: "other@example.com" }), false);
});

test("unverified or missing identities are rejected", () => {
  assert.equal(isSameVerifiedGoogleIdentity(testagram, { ...blogger, emailVerified: false }), false);
  assert.equal(isSameVerifiedGoogleIdentity(testagram, { ...blogger, sub: "", email: "" }), false);
});

test("Blogger OAuth binds consent to the signed-in Testagram user but permits a separate Google account", () => {
  const start = worker.indexOf('const bloggerCookie=getCookie(r,"flixnet_blogger_oauth")');
  const next = worker.indexOf('if(p==="/auth/youtube/start"', start);
  const callback = worker.slice(start, next > start ? next : start + 6000);
  assert.match(worker, /const cookie="flixnet_blogger_oauth="\+state\+"\."\+verifier\+"\."\+me\.id/);
  assert.match(callback, /expectedUserId!==me\.id/);
  assert.doesNotMatch(callback, /isSameVerifiedGoogleIdentity/);
  assert.match(callback, /verifyGoogleIdToken\(tok\.id_token,oauthClientId\(e\)\)/);
  assert.match(callback, /existingBloggerLink\.google_identity_verified_at/);
  assert.match(callback, /bloggerTokenCache\.delete\(me\.id\)/);
});

test("all Blogger token refreshes verify the linked Blogger identity and revoke only unverifiable grants", () => {
  assert.match(worker, /if\(!await enforceBloggerIdentityBinding\(userId,e\)\)/);
  assert.match(worker, /UPDATE connected_blogs SET role='REVOKED' WHERE user_id=\?/);
  assert.match(worker, /if\(row\.blogger_identity_verified_at&&row\.blogger_google_sub&&row\.blogger_email\)return true/);
  assert.match(worker, /identity\.email_verified!==true/);
  assert.match(worker, /SET google_sub=\?,google_email=\?,google_identity_verified_at=CURRENT_TIMESTAMP/);
});

test("Mail2Blogger links a separately verified Gmail sender through the session-bound OAuth state", () => {
  const start = worker.indexOf("if(mailCookie){");
  const end = worker.indexOf('const bloggerCookie=getCookie(r,"flixnet_blogger_oauth")', start);
  const callback = worker.slice(start, end);
  assert.match(callback, /expectedUserId!==me\.id/);
  assert.match(callback, /verifyGoogleIdToken\(tokens\.id_token,oauthClientId\(e\)\)/);
  assert.match(callback, /identity\.email_verified!==true/);
  assert.match(callback, /isSameVerifiedGoogleIdentity\(\{sub:identity\.sub,email:identity\.email,emailVerified:identity\.email_verified\}/);
  assert.doesNotMatch(callback, /isSameVerifiedGoogleIdentity\(\{sub:me\.google_sub,email:me\.email/);
  assert.match(callback, /mailTokenCache\.delete\(me\.id\)/);
});

test("legacy Blogger grants require a fresh post-migration identity proof before reuse", () => {
  assert.match(migration, /ADD COLUMN google_identity_verified_at TEXT/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS blogger_onboarding[\s\S]*google_identity_verified_at TEXT/);
  assert.match(worker, /b\.google_identity_verified_at AS blogger_identity_verified_at/);
  assert.match(worker, /if\(row\.blogger_identity_verified_at&&row\.blogger_google_sub&&row\.blogger_email\)return true/);
  assert.match(worker, /openidconnect\.googleapis\.com\/v1\/userinfo/);
  assert.match(worker, /google_identity_verified_at=CURRENT_TIMESTAMP/);
  assert.match(worker, /existingBloggerLink\.google_identity_verified_at\)refreshToken=await decrypt/);
  assert.match(deployWorkflow, /Require fresh Blogger Google identity proof for existing connections/);
  assert.match(mailMigration, /ADD COLUMN google_sub TEXT/);
  assert.match(mailMigration, /ADD COLUMN google_email TEXT/);
  assert.match(deployWorkflow, /Require matching Google identity for Mail2Blogger credentials/);
  assert.match(worker, /SELECT encrypted_refresh_token,granted_scopes,google_sub,google_email FROM blogger_mail_credentials/);
  assert.match(worker, /identity\.sub!==linkedGoogleSub/);
  assert.match(worker, /const gmailAuthorized=!!grant&&!!grant\.google_sub&&!!grant\.google_email/);
});

test("account modal explains identity mismatch and never sends existing-blog users straight to create", () => {
  assert.match(app, /bloggerOnboarding\.last_error_code===\"google_account_mismatch\"/);
  assert.match(app, /Reconnect the Google account that owns your blogs; it can be different from your Testagram sign-in/);
  assert.match(app, /Check my existing Blogger blogs/);
  assert.match(app, /Create a Blogger blog only if you do not already own one/);
  assert.doesNotMatch(app, /Create your Blogger blog with that account, then return here/);
});

test("settings explains that the linked Blogger account may differ from Testagram sign-in", () => {
  assert.match(settings, /can be different from your Testagram sign-in/);
  assert.match(settings, /legacy_identity_reverified_refresh_pending/);
  assert.match(settings, /Invalid redirect value/);
  assert.match(app, /Reconnect the Google account that owns my blogs/);
  assert.doesNotMatch(app, /separateGoogleAccountAvailable/);
  assert.match(mailSettings, /Gmail account that should send photos to this Blogger blog/);
  assert.match(worker, /verifyGoogleIdToken\(tok\.id_token,oauthClientId\(e\)\)/);
  assert.match(worker, /googleEmail:bloggerOnboarding\?\.google_identity_verified_at\?bloggerOnboarding\.google_email\|\|null:null/);
  assert.doesNotMatch(worker, /tokeninfo\?id_token=/);
});


test("Mail2Blogger cannot reuse an unbound or different-account legacy Gmail refresh token", () => {
  assert.match(worker, /SELECT encrypted_refresh_token,granted_scopes,google_sub,google_email FROM blogger_mail_credentials/);
  assert.match(worker, /Reconnect the Gmail account that should send images to your Blogger blogs/);
  assert.match(worker, /if\(!row\|\|!linkedGoogleSub\|\|!linkedGoogleEmail/);
  assert.match(worker, /openidconnect\.googleapis\.com\/v1\/userinfo/);
  assert.match(mailMigration, /ALTER TABLE blogger_mail_credentials ADD COLUMN google_sub TEXT/);
  assert.match(mailMigration, /ALTER TABLE blogger_mail_credentials ADD COLUMN google_email TEXT/);
  assert.match(deployWorkflow, /Require matching Google identity for Mail2Blogger credentials/);
});
