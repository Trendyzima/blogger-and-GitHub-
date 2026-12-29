import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dispatchVpsWakeSignal } from "../worker/d1-journal.ts";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const client = readFileSync(new URL("../worker/d1-journal.ts", import.meta.url), "utf8");
const quota = readFileSync(new URL("../worker/d1-quota.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261227_d1_like_journal.sql", import.meta.url), "utf8");
const has = (source, fragment) => assert.ok(source.includes(fragment), "missing expected source fragment: " + fragment);

test("journal client signs exact requests and pins its private ingress host", () => {
  for (const value of ['D1_JOURNAL_ENABLED !== "true"', 'JOURNAL_HOST = "ingest.blueski.top"', "X-Testagram-Timestamp", "X-Testagram-Nonce", "X-Testagram-Signature", 'crypto.subtle.sign("HMAC"', 'redirect: "manual"', "AbortSignal.timeout(4000)", "verifyD1JournalPayloadDigest", "previousSequence = 0", "command.sequence <= previousSequence", "commandIds.has(command.command_id)"]) has(client, value);
});

test("only classified D1 quota/capacity failures may queue Like or Unlike", () => {
  for (const value of ["classifyD1QuotaFailure", "D1QuotaResource", '"rows_read"', '"rows_written"', "Your account has exceeded D1's free tier daily row read limit", "Your account has exceeded D1's free tier daily row write limit", "isD1WriteCapacityError"]) has(quota, value);
  for (const value of ["isD1WriteCapacityError", "submitD1JournalCommand", "pending:true", "D1_WRITE_AND_JOURNAL_UNAVAILABLE"]) has(worker, value);
});

test("D1 write exhaustion is reported to the VPS independently of durable command acceptance", () => {
  for (const value of ['"/v1/continuity/quota-signal"', 'resource, window: "daily"', "observed_at: Math.floor(Date.now() / 1000)", 'result.state !== "takeover"']) has(client, value);
  has(worker, 'reportD1QuotaFailure(e,"d1.rows_written")');
  has(worker, "Promise.allSettled([");
});

test("public feed reports exact D1 read exhaustion to the VPS without weakening feed privacy", () => {
  has(worker, 'classifyD1QuotaFailure(error)==="rows_read"');
  has(worker, 'reportD1QuotaFailure(e,"d1.rows_read")');
  has(worker, 'code:"D1_READ_QUOTA_EXHAUSTED"');
  has(worker, "COALESCE(c.is_private,0)=0");
  has(worker, "upper(cb.role) IN ('ADMIN','AUTHOR')");
});

test("replay verifies payload, actor, visibility, idempotency and commits before acknowledgement", () => {
  const start = worker.indexOf("async function replayD1Journal");
  const end = worker.indexOf("async function communityQuestionVisibleTo");
  assert.ok(start >= 0 && end > start, "replay function boundaries found");
  const replay = worker.slice(start, end);
  for (const value of ["verifyD1JournalPayloadDigest", "SELECT id FROM users WHERE id=?", "checkSocialPostVisibility", "d1_journal_applied_commands", "SELECT payload_sha256,notify_like FROM d1_journal_applied_commands", "A command whose D1 ledger already committed must finish its notification", "NOT EXISTS(SELECT 1 FROM reactions", "await e.DB.batch([", "notifyPostOwner(e,command.actor_id", 'acknowledgeD1JournalCommand(e,command.command_id,lease.lease_id,"applied")']) has(replay, value);
  assert.ok(replay.indexOf("SELECT payload_sha256,notify_like") < replay.indexOf("if(command.expires_at<=now)"));
  assert.ok(replay.indexOf("await e.DB.batch([") < replay.indexOf('"applied"'));
});

test("D1 journal ledger is metadata-only and command ID is unique", () => {
  for (const value of ["command_id TEXT PRIMARY KEY", "payload_sha256 TEXT NOT NULL", "liked INTEGER NOT NULL CHECK(liked IN (0,1))"]) has(migration, value);
  assert.doesNotMatch(migration, /CREATE TABLE.*reactions/i);
  assert.doesNotMatch(migration, /CREATE TABLE.*users/i);
});

test("scheduled replay is gated by explicit journal configuration", () => {
  has(worker, "if(isD1JournalConfigured(e))ctx.waitUntil(replayD1Journal(e))");
});

test("exact D1 quota exhaustion dispatches a bounded team-owned VPS wake event", () => {
  for (const value of [
    'BLUESKI_ACTIONS_WEBHOOK_TOKEN?: string',
    'WAKE_REPOSITORY = "Trendyzima/Testagram-backend-"',
    'WAKE_EVENT = "blueski-vps-wake"',
    'event_type: WAKE_EVENT',
    'resource,',
    'redirect: "manual"',
    'AbortSignal.timeout(5000)',
    'vps_wake_dispatch_not_configured'
  ]) has(client, value);
  has(worker, 'dispatchVpsWakeSignal(e,"d1.rows_read")');
  has(worker, 'dispatchVpsWakeSignal(e,"d1.rows_written")');
  has(worker, 'BLUESKI_ACTIONS_WEBHOOK_TOKEN?:string');
});

test("VPS wake dispatch is authenticated, resource-scoped, bounded and coalesced", async () => {
  await assert.rejects(
    dispatchVpsWakeSignal({}, "d1.rows_read"),
    /vps_wake_dispatch_not_configured/
  );
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, payload: JSON.parse(init.body) });
    return new Response(null, { status: 204 });
  };
  try {
    const env = { BLUESKI_ACTIONS_WEBHOOK_TOKEN: "test-token-with-sufficient-length" };
    await Promise.all([
      dispatchVpsWakeSignal(env, "d1.rows_read"),
      dispatchVpsWakeSignal(env, "d1.rows_read")
    ]);
    assert.equal(calls.length, 1, "same-resource wake signals are coalesced");
    const call = calls[0];
    assert.equal(call.url, "https://api.github.com/repos/Trendyzima/Testagram-backend-/dispatches");
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.redirect, "manual");
    assert.equal(call.init.signal instanceof AbortSignal, true);
    assert.equal(call.init.headers.Authorization, "Bearer test-token-with-sufficient-length");
    assert.equal(call.payload.event_type, "blueski-vps-wake");
    assert.equal(call.payload.client_payload.resource, "d1.rows_read");
    assert.match(call.payload.client_payload.request_id, /^wake_[0-9]{10}$/);
    assert.doesNotMatch(JSON.stringify(call.payload), /actor_id|post_key|email|token|content|media_url/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
