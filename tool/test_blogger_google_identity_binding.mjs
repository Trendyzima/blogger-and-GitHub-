import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSameVerifiedGoogleIdentity } from "../worker/blogger-identity.ts";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const settings = readFileSync(new URL("../src/BloggerConnectionSettings.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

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

test("settings never advertises cross-account Blogger connections", () => {
  assert.match(settings, /same verified Google account/);
  assert.doesNotMatch(settings, /can be different Google accounts/);
  assert.doesNotMatch(app, /separateGoogleAccountAvailable/);
});
