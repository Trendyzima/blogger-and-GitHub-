import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker,schema,migration,bloggerMigration,workflow] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261216_mobile_auth.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261218_mobile_blogger_oauth_transactions.sql", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8"),
]);

test("mobile OAuth uses the single registered application redirect and PKCE", () => {
  assert.match(worker, /MOBILE_REDIRECT_URI="testagram:\/\/oauth\/callback"/);
  assert.match(worker, /p==="\/auth\/google\/mobile\/start"/);
  assert.match(worker, /code_challenge_method:"S256"/);
  assert.match(worker, /code_challenge/);
  assert.match(worker, /mobileState!==state/);
});

test("authorization codes are short-lived, hashed, PKCE-bound and single-use", () => {
  assert.match(worker, /INSERT INTO mobile_auth_codes\(code_hash,user_id,code_challenge,redirect_uri,expires_at,created_at\)/);
  assert.match(worker, /now\+90/);
  assert.match(worker, /DELETE FROM mobile_auth_codes WHERE code_hash=\? AND code_challenge=\? AND redirect_uri=\? AND expires_at>\?/);
  assert.match(worker, /Mobile authorization code has already been used/);
  assert.match(migration, /code_hash TEXT PRIMARY KEY/);
  assert.match(migration, /code_challenge TEXT NOT NULL/);
});

test("mobile sessions use short-lived access tokens and rotating refresh tokens", () => {
  assert.match(worker, /MOBILE_ACCESS_TTL=900/);
  assert.match(worker, /MOBILE_REFRESH_TTL=2592000/);
  assert.match(worker, /access_token_hash/);
  assert.match(worker, /UPDATE mobile_refresh_tokens SET consumed_at=\? WHERE token_hash=\? AND consumed_at IS NULL/);
  assert.match(worker, /Refresh-token reuse detected/);
  assert.match(worker, /UPDATE mobile_sessions SET revoked_at=COALESCE\(revoked_at,\?\) WHERE session_id=\?/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS mobile_refresh_tokens/);
});

test("Main's existing authorization helper accepts only valid mobile bearer sessions", () => {
  assert.match(worker, /Authorization/);
  assert.match(worker, /ms\.access_token_hash=\?/);
  assert.match(worker, /ms\.access_expires_at>\?/);
  assert.match(worker, /ms\.revoked_at IS NULL/);
  assert.match(worker, /p==="\/api\/mobile\/auth\/session"/);
});

test("production deploy requires the D1 migration to be explicitly applied and verified", () => {
  assert.ok(workflow.includes("github.event_name == 'push' || inputs.apply_d1_migrations"));
  assert.match(workflow, /20261216_mobile_auth\.sql/);
  assert.match(workflow, /SELECT code_hash FROM mobile_auth_codes LIMIT 0/);
  assert.match(workflow, /SELECT access_token_hash FROM mobile_sessions LIMIT 0/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS mobile_auth_codes/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS mobile_sessions/);
});

assert.match(worker, /bearerRequest=\/\^Bearer \/i.test\(r.headers.get\("Authorization"\)\|\|""\)/);
assert.match(worker, /!bearerRequest&&!isAllowedOrigin\(origin,e\.APP_ORIGIN\)/);


test("native Blogger authorization is bearer-bound and persists a short-lived PKCE transaction", () => {
  assert.match(worker, /api\\/mobile\\/blogger\\/authorization\\/start/);
  assert.match(worker, /mobile_blogger_oauth_transactions/);
  assert.match(worker, /DELETE FROM mobile_blogger_oauth_transactions WHERE state_hash=\\? AND expires_at>\\? RETURNING user_id,encrypted_code_verifier/);
  assert.match(worker, /testagram:\/\/oauth\/blogger\/callback/);
  assert.match(migration, /state_hash TEXT PRIMARY KEY/);
  assert.match(migration, /encrypted_code_verifier TEXT NOT NULL/);
  assert.match(bloggerMigration, /CREATE TABLE IF NOT EXISTS mobile_blogger_oauth_transactions/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS mobile_blogger_oauth_transactions/);
  assert.match(workflow, /20261218_mobile_blogger_oauth_transactions\\.sql/);
});
