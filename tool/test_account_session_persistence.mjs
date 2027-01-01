import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
const audit = await readFile(new URL("./audit-account-session-schema.sh", import.meta.url), "utf8");
const workflow = await readFile(new URL("../.github/workflows/account-session-persistence-audit.yml", import.meta.url), "utf8");
const migration = await readFile(new URL("../worker/migrations/20261227_account_session_schema_only.sql", import.meta.url), "utf8");
const bloggerIdentityMigration = await readFile(new URL("../worker/migrations/20261227_blogger_onboarding_google_identity_columns.sql", import.meta.url), "utf8");
const repairWorkflow = await readFile(new URL("../.github/workflows/apply-account-session-schema-repair.yml", import.meta.url), "utf8");

test("account bootstrap is read-only and remains available when D1 writes are exhausted", () => {
  const start = worker.indexOf('if(p==="/api/me")');
  const end = worker.indexOf('if(p==="/api/videos/sync"', start);
  assert.ok(start >= 0 && end > start, "account bootstrap route boundaries found");
  const route = worker.slice(start, end);
  for (const stage of [
    "session_lookup",
    "email_identity_read",
    "media_identity_read",
    "blogger_grant_read",
    "connected_blogs_read",
    "blogger_onboarding_read",
    "member_profile_read",
    "account_response",
  ]) assert.ok(route.includes('accountStage="'+stage+'"'), "missing read stage " + stage);
  assert.doesNotMatch(route, /\.run\s*\(|\.batch\s*\(/, "GET /api/me must not issue D1 writes");
  assert.doesNotMatch(route, /ensureTestagramProfile|enforceBloggerIdentityBinding/, "bootstrap must not provision or reverify by writing");
  assert.match(route, /failureStage:accountStage/);
  assert.match(route, /Account session persistence failed/);
  assert.doesNotMatch(route, /console\.error\([^;]*userId/);
});

test("production D1 audit checks schema only and does not select member records", () => {
  assert.match(audit, /SELECT state_hash,encrypted_code_verifier,expires_at,created_at FROM google_oauth_transactions LIMIT 0/);
  assert.match(audit, /SELECT bucket_key,window_start,hits FROM rate_limits LIMIT 0/);
  assert.match(audit, /SELECT id_hash,user_id,expires_at,created_at FROM sessions LIMIT 0/);
  assert.match(audit, /SELECT session_id,user_id,access_token_hash,access_expires_at,created_at,revoked_at FROM mobile_sessions LIMIT 0/);
  assert.match(audit, /SELECT token_hash,session_id,expires_at,created_at,consumed_at,revoked_at FROM mobile_refresh_tokens LIMIT 0/);
  assert.match(audit, /SELECT revocation_key,user_id,expires_at,revoked_at FROM auth_session_revocations LIMIT 0/);
  assert.match(audit, /SELECT id,user_id,email,is_primary,verified_at,source FROM testagram_email_identities LIMIT 0/);
  assert.match(audit, /SELECT user_id,handle,bio FROM testagram_profiles LIMIT 0/);
  assert.match(audit, /SELECT user_id,status,last_error_code,google_sub,google_email,google_identity_verified_at,updated_at FROM blogger_onboarding LIMIT 0/);
  assert.match(audit, /SELECT user_id,username,bio,blogger_profile_url FROM testagram_member_profiles LIMIT 0/);
  assert.match(audit, /no such table\|no such column\|no such view/);
  assert.match(audit, /no member rows or Blogger records are read or changed/);
});


test("schema audit runs on main changes without deploying or mutating production", () => {
  assert.match(workflow, /push:\s*\n\s*branches: \[main\]/);
  assert.match(workflow, /paths:/);
  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /Read-only production D1 account-session schema audit/);
  assert.doesNotMatch(workflow, /wrangler deploy|d1 execute .*--file|workers\/domains/);
});

test("production repair migration creates only empty schema structures", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS blogger_onboarding/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS google_oauth_transactions/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_google_oauth_transactions_expiry/);
  assert.doesNotMatch(migration, /^\s*(INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|REPLACE\s+INTO|DROP\s+|ALTER\s+)/im);
  assert.match(repairWorkflow, /confirm_schema_only_repair == true/);
  assert.match(repairWorkflow, /APPROVE_ACCOUNT_SESSION_SCHEMA_REPAIR/);
  assert.match(repairWorkflow, /event_name == 'push'/);
  assert.match(repairWorkflow, /migrations_dir = ".account-session-repair-migrations"/);
  assert.match(repairWorkflow, /migrations apply blueski-core --remote .*--force/);
  assert.match(repairWorkflow, /confirm_schema_only_repair == true/);
  assert.match(repairWorkflow, /account-session-migrations-before/);
  assert.match(repairWorkflow, /account-session-migrations-after/);
  assert.doesNotMatch(repairWorkflow, /wrangler deploy/);
});

test("Blogger Google identity schema repair is additive and does not backfill legacy grants", () => {
  assert.match(bloggerIdentityMigration, /ALTER TABLE blogger_onboarding ADD COLUMN google_sub TEXT/);
  assert.match(bloggerIdentityMigration, /ALTER TABLE blogger_onboarding ADD COLUMN google_email TEXT/);
  assert.doesNotMatch(bloggerIdentityMigration, /^\s*(INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|REPLACE\s+INTO|DROP\s+)/im);
  assert.ok(repairWorkflow.includes("20261227_blogger_onboarding_google_identity_columns.sql"));
  assert.match(repairWorkflow, /only the single isolated Blogger identity-column repair/);
});
