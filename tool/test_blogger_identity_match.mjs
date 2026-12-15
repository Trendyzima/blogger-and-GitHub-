import test from "node:test";
import assert from "node:assert/strict";
import { googleIdentityMatches } from "../worker/google-identity.ts";

const member = { google_sub: "google-sub-123", email: "Creator@Example.com" };

test("Blogger authorization must use the same verified Google identity as Testagram sign-in", () => {
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "creator@example.com", email_verified: true
  }), true);
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "creator@example.com", email_verified: "true"
  }), true);
});

test("rejects a different Google account even if its email text is supplied", () => {
  assert.equal(googleIdentityMatches(member, {
    sub: "another-google-sub", email: "Creator@Example.com", email_verified: true
  }), false);
});

test("rejects a different email even when the Google subject is unexpectedly reused", () => {
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "attacker@example.com", email_verified: true
  }), false);
});

test("rejects unverified or missing claims and normalizes email case and whitespace", () => {
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "creator@example.com", email_verified: false
  }), false);
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "creator@example.com", email_verified: "false"
  }), false);
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: "", email_verified: true
  }), false);
  assert.equal(googleIdentityMatches(member, {
    sub: "google-sub-123", email: " creator@example.com ", email_verified: true
  }), true, "email comparison normalizes surrounding whitespace and case");
});

test("Worker enforces identity equality in both Blogger and Mail2Blogger OAuth callbacks", async () => {
  const { readFileSync } = await import("node:fs");
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.equal((worker.match(/googleIdentityMatches\(me,identity\)/g) || []).length, 2);
  assert.match(worker, /googleIdentityMatches\(me,identity\).*account_mismatch/);
  assert.match(worker, /async function assertBloggerIdentityBound\(userId:string,e:Env\)/);
  assert.equal((worker.match(/await assertBloggerIdentityBound\(userId,e\)/g) || []).length, 2, "Blogger and Gmail token paths must validate persisted identity before using cached grants");
  assert.match(worker, /b\.google_sub AS blogger_sub,b\.google_email AS blogger_email/);
});
