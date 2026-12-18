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

test("Blogger OAuth callback enforces matching verified Testagram and Blogger identities", () => {
  assert.match(worker, /isSameVerifiedGoogleIdentity\(\{sub:me\.google_sub,email:me\.email,emailVerified:Number\(me\.email_verified\)===1\}/);
  assert.match(worker, /google_account_mismatch/);
});

test("all Blogger token refreshes are guarded and mismatched accounts lose connected-blog access", () => {
  assert.match(worker, /if\(!await enforceBloggerIdentityBinding\(userId,e\)\)/);
  assert.match(worker, /UPDATE connected_blogs SET role='REVOKED' WHERE user_id=\?/);
  assert.match(worker, /if\(bloggerGrant\)await enforceBloggerIdentityBinding\(me\.id,e\)/);
});


test("Mail2Blogger media delivery also requires the same verified Google account and email", () => {
  const start = worker.indexOf('if(p==="/auth/blogger/mail2blogger/start")');
  const end = worker.indexOf('const bloggerCookie=', start);
  assert.ok(start >= 0 && end > start, "Mail2Blogger OAuth callback must be present");
  assert.match(worker.slice(start, end), /isSameVerifiedGoogleIdentity/);
});

test("legacy Blogger grants require a fresh post-migration identity proof before reuse", () => {
  assert.match(migration, /ADD COLUMN google_identity_verified_at TEXT/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS blogger_onboarding[\s\S]*google_identity_verified_at TEXT/);
  assert.match(worker, /b\.google_identity_verified_at AS blogger_identity_verified_at/);
  assert.match(worker, /!!row\.blogger_identity_verified_at&&isSameVerifiedGoogleIdentity/);
  assert.match(worker, /google_identity_verified_at=CURRENT_TIMESTAMP/);
  assert.match(worker, /existingBloggerLink\.google_identity_verified_at\)refreshToken=await decrypt/);
  assert.match(deployWorkflow, /Require fresh Blogger Google identity proof for existing connections/);
  assert.match(mailMigration, /ADD COLUMN google_sub TEXT/);
  assert.match(mailMigration, /ADD COLUMN google_email TEXT/);
  assert.match(deployWorkflow, /Require matching Google identity for Mail2Blogger credentials/);
  assert.match(worker, /m\.google_sub,m\.google_email,u\.google_sub AS testagram_google_sub/);
  assert.match(worker, /isSameVerifiedGoogleIdentity\(\{sub:row\.testagram_google_sub,email:row\.testagram_email/);
  assert.match(worker, /const gmailAuthorized=!!grant&&isSameVerifiedGoogleIdentity/);
});

test("account modal explains identity mismatch and never sends existing-blog users straight to create", () => {
  assert.match(app, /bloggerOnboarding\.last_error_code===\"google_account_mismatch\"/);
  assert.match(app, /blocked this Blogger connection because it could not verify that it belongs to the same Google identity/);
  assert.match(app, /Check my existing Blogger blogs/);
  assert.match(app, /Create a Blogger blog only if you do not already own one/);
  assert.doesNotMatch(app, /Create your Blogger blog with that account, then return here/);
});

test("settings never advertises cross-account Blogger connections", () => {
  assert.match(settings, /same verified Google account/);
  assert.doesNotMatch(settings, /can be different Google accounts/);
  assert.doesNotMatch(app, /separateGoogleAccountAvailable/);
  assert.match(app, /Use the same verified Google account and email for Testagram sign-in and Blogger/);
  assert.match(mailSettings, /same verified Google account and email used for your Testagram sign-in and connected Blogger blog/);
  assert.match(worker, /verifyGoogleIdToken\(tok\.id_token,oauthClientId\(e\)\)/);
  assert.doesNotMatch(worker, /tokeninfo\?id_token=/);
});


test("Mail2Blogger cannot reuse an unbound or different-account legacy Gmail refresh token", () => {
  assert.match(worker, /m\.google_sub,m\.google_email,u\.google_sub AS testagram_google_sub/);
  assert.match(worker, /Reconnect Gmail using the same verified Google account and email/);
  assert.match(worker, /if\(!row\|\|!isSameVerifiedGoogleIdentity/);
  assert.match(mailMigration, /ALTER TABLE blogger_mail_credentials ADD COLUMN google_sub TEXT/);
  assert.match(mailMigration, /ALTER TABLE blogger_mail_credentials ADD COLUMN google_email TEXT/);
  assert.match(deployWorkflow, /Require matching Google identity for Mail2Blogger credentials/);
});
