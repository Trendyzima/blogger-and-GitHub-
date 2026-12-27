import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const client = readFileSync(new URL("../worker/d1-journal.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261227_d1_like_journal.sql", import.meta.url), "utf8");

test("journal client signs the exact request and pins its private ingress host", () => {
  assert.match(client, /D1_JOURNAL_ENABLED !== "true"/);
  assert.match(client, /JOURNAL_HOST = "ingest\\.blueski\\.top"/);
  assert.match(client, /X-Testagram-Timestamp/);
  assert.match(client, /X-Testagram-Nonce/);
  assert.match(client, /X-Testagram-Signature/);
  assert.match(client, /crypto\\.subtle\\.sign\\("HMAC"/);
  assert.match(client, /redirect: "manual"/);
  assert.match(client, /AbortSignal\\.timeout\\(4000\\)/);
  assert.match(client, /verifyD1JournalPayloadDigest/);
  assert.match(client, /previousSequence = 0/);
  assert.match(client, /command\\.sequence <= previousSequence/);
  assert.match(client, /commandIds\\.has\\(command\\.command_id\\)/);
});

test("only classified D1 quota/capacity failures may queue Like or Unlike", () => {
  assert.match(worker, /function isD1WriteCapacityError/);
  assert.match(worker, /D1_ERROR:\\s*Your account has exceeded D1's free tier daily row write limit/);
  assert.match(worker, /D1_ERROR:\\s*7500/);
  assert.match(worker, /D1_ERROR:\\s*7501/);
  assert.match(worker, /daily|quota|row writes?/);
  assert.match(worker, /if\\(!isD1WriteCapacityError\\(err\\)\\)throw err/);
  assert.match(worker, /submitD1JournalCommand\\(e,command\\)/);
  assert.match(worker, /if\\(existed===liked\\)/);
  assert.match(worker, /Math\\.max\\(0,countBefore\\+\\(liked\\?1:-1\\)\\)/);
  assert.match(worker, /pending:true/);
  assert.match(worker, /D1_WRITE_AND_JOURNAL_UNAVAILABLE/);
});

test("journal replay revalidates actor and visibility, verifies digest, and acknowledges after D1", () => {
  const replay = worker.slice(worker.indexOf("async function replayD1Journal"), worker.indexOf("async function communityQuestionVisibleTo"));
  assert.match(replay, /verifyD1JournalPayloadDigest/);
  assert.match(replay, /SELECT id FROM users WHERE id=\\?/);
  assert.match(replay, /checkSocialPostVisibility/);
  assert.match(replay, /d1_journal_applied_commands/);
  assert.match(replay, /SELECT payload_sha256,notify_like FROM d1_journal_applied_commands/);
  assert.ok(replay.indexOf("SELECT payload_sha256,notify_like") < replay.indexOf("if(command.expires_at<=now)"));
  assert.ok(replay.indexOf("SELECT payload_sha256,notify_like") < replay.indexOf("SELECT id FROM users"));
  assert.match(replay, /A command whose D1 ledger already committed must finish its notification/);
  assert.match(replay, /Number\\(appliedAfter\\.notify_like\\)===1/);
  assert.match(replay, /NOT EXISTS\\(SELECT 1 FROM reactions/);
  assert.match(replay, /await e\\.DB\\.batch\\(\\[/);
  assert.match(replay, /notifyPostOwner\\(e,command\\.actor_id/);
  assert.match(replay, /acknowledgeD1JournalCommand\\(e,command\\.command_id,lease\\.lease_id,"applied"\\)/);
  assert.ok(replay.indexOf("await e.DB.batch([") < replay.indexOf(',"applied")'));
});

test("D1 ledger is metadata-only and command ID is unique", () => {
  assert.match(migration, /command_id TEXT PRIMARY KEY/);
  assert.match(migration, /payload_sha256 TEXT NOT NULL/);
  assert.match(migration, /liked INTEGER NOT NULL CHECK\\(liked IN \\(0,1\\)\\)/);
  assert.doesNotMatch(migration, /CREATE TABLE.*reactions/i);
  assert.doesNotMatch(migration, /CREATE TABLE.*users/i);
});

test("scheduled replay is disabled unless the explicit feature flag and ingress credentials exist", () => {
  assert.match(worker, /if\\(isD1JournalConfigured\\(e\\)\\)ctx\\.waitUntil\\(replayD1Journal\\(e\\)\\)/);
});
