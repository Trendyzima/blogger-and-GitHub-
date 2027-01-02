import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dispatchVpsWakeSignal, putPublicFeedSnapshot, getPublicFeedSnapshot, submitD1JournalCommand, leaseD1JournalCommands, verifyD1JournalPayloadDigest } from "../worker/d1-journal.ts";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const client = readFileSync(new URL("../worker/d1-journal.ts", import.meta.url), "utf8");
const quota = readFileSync(new URL("../worker/d1-quota.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261227_d1_like_journal.sql", import.meta.url), "utf8");
const has = (source, fragment) => assert.ok(source.includes(fragment), "missing expected source fragment: " + fragment);

test("journal client uses Cloudflare Access service-token auth and pins its private ingress host", () => {
  for (const value of ['D1_JOURNAL_ENABLED !== "true"', 'JOURNAL_HOST = "ingest.blueski.top"', "X-Testagram-Timestamp", "X-Testagram-Nonce", "X-Testagram-Signature", "D1_JOURNAL_HMAC_KEY", "CF-Access-Client-Id", "CF-Access-Client-Secret", 'redirect: "manual"', "AbortSignal.timeout(4000)", "verifyD1JournalPayloadDigest", "previousSequence = 0", "command.sequence <= previousSequence", "commandIds.has(command.command_id)"]) has(client, value);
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

test("Blogger reconciliation commands are Access-authenticated, bounded and idempotency-ready", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ command_id: calls[0].body.command_id, status: "pending", duplicate: false }), {
      status: 202, headers: { "content-type": "application/json" }
    });
  };
  try {
    const env = {
      D1_JOURNAL_ENABLED: "true",
      D1_JOURNAL_URL: "https://ingest.blueski.top",
      D1_JOURNAL_ACCESS_CLIENT_ID: "ci-client-id",
      D1_JOURNAL_ACCESS_CLIENT_SECRET: "ci-client-secret",
      D1_JOURNAL_HMAC_KEY: "j".repeat(64)
    };
    const createdAt = Math.floor(Date.now() / 1000);
    const command = {
      command_id: "blogger_command_123456789",
      operation: "blogger.blogs.reconcile.v1",
      actor_id: "user_1234567890",
      google_sub: "google-subject-123456789",
      post_key: "",
      liked: false,
      blogs: [{ id: "123456789012345", name: "Member blog", url: "http://creator.example/blog", role: "AUTHOR" }],
      created_at: createdAt,
      expires_at: createdAt + 86400
    };
    const accepted = await submitD1JournalCommand(env, command);
    assert.equal(accepted.command_id, command.command_id);
    assert.equal(accepted.status, "pending");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.operation, "blogger.blogs.reconcile.v1");
    assert.equal(calls[0].body.google_sub, command.google_sub);
    assert.deepEqual(calls[0].body.blogs, command.blogs);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.redirect, "manual");
    assert.equal(calls[0].init.headers["CF-Access-Client-Id"], "ci-client-id");
    assert.equal(calls[0].init.headers["CF-Access-Client-Secret"], "ci-client-secret");
    assert.ok(calls[0].init.headers["X-Testagram-Nonce"]);
    assert.match(calls[0].init.headers["X-Testagram-Signature"], /^[a-f0-9]{64}$/);
    await assert.rejects(() => submitD1JournalCommand(env, {
      ...command,
      command_id: "blogger_command_987654321",
      blogs: [{ ...command.blogs[0], role: "READER" }]
    }), /d1_journal_command_invalid/);
    assert.equal(calls.length, 1, "invalid ownership claims must be rejected before reaching the VPS");
    await assert.rejects(() => submitD1JournalCommand(env, { ...command, command_id: "blogger_command_111111111", google_sub: "" }), /d1_journal_command_invalid/);
    assert.equal(calls.length, 1, "commands without verified Google identity must never reach the VPS");
    await assert.rejects(() => submitD1JournalCommand(env, {
      command_id: "reaction_command_123456789",
      operation: "reaction.set.v1",
      actor_id: "user_1234567890",
      google_sub: "unexpected-google-subject",
      post_key: "https://example.test/post",
      liked: true,
      created_at: createdAt,
      expires_at: createdAt + 86400
    }), /d1_journal_command_invalid/);
    assert.equal(calls.length, 1, "reaction commands must not accept Blogger identity fields");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("owner-scoped Blogger sync commands pass client admission and lease validation", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), init, body });
    if (String(url).endsWith("/v1/journal/lease")) {
      const command = {
        command_id: "blogsync_command_123456789",
        operation: "blogger.blog.sync.v1",
        actor_id: "user_1234567890",
        google_sub: "google-subject-123456789",
        blog_id: "123456789012345",
        post_key: "",
        liked: false,
        created_at: Math.floor(Date.now() / 1000),
        expires_at: Math.floor(Date.now() / 1000) + 86400,
        payload_sha256: "a".repeat(64),
        sequence: 1,
        status: "leased",
        lease_id: body.lease_id,
        lease_until: Math.floor(Date.now() / 1000) + 60,
        attempts: 1
      };
      return new Response(JSON.stringify({ lease_id: body.lease_id, commands: [command] }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ command_id: body.command_id, status: "pending", duplicate: false }), {
      status: 202, headers: { "content-type": "application/json" }
    });
  };
  try {
    const env = {
      D1_JOURNAL_ENABLED: "true",
      D1_JOURNAL_URL: "https://ingest.blueski.top",
      D1_JOURNAL_ACCESS_CLIENT_ID: "ci-client-id",
      D1_JOURNAL_ACCESS_CLIENT_SECRET: "ci-client-secret",
      D1_JOURNAL_HMAC_KEY: "j".repeat(64)
    };
    const now = Math.floor(Date.now() / 1000);
    const command = {
      command_id: "blogsync_command_123456789",
      operation: "blogger.blog.sync.v1",
      actor_id: "user_1234567890",
      google_sub: "google-subject-123456789",
      blog_id: "123456789012345",
      post_key: "",
      liked: false,
      created_at: now,
      expires_at: now + 86400
    };
    const accepted = await submitD1JournalCommand(env, command);
    assert.equal(accepted.status, "pending");
    const lease = await leaseD1JournalCommands(env, 10);
    assert.equal(lease.commands.length, 1);
    assert.equal(lease.commands[0].operation, "blogger.blog.sync.v1");
    assert.equal(lease.commands[0].blog_id, command.blog_id);
    assert.equal(lease.commands[0].google_sub, command.google_sub);
    assert.ok(calls.every(call => call.init.method === "POST" && call.init.redirect === "manual"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("first-time Blogger grant recovery accepts encrypted-only journal payloads and verifies their canonical digest", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const now = Math.floor(Date.now() / 1000);
  const command = {
    command_id: "bloggergrant_command_123456789",
    operation: "blogger.blogs.reconcile.v1",
    actor_id: "user_1234567890",
    google_sub: "google-subject-123456789",
    encrypted_refresh_token: "a".repeat(64),
    post_key: "",
    liked: false,
    created_at: now,
    expires_at: now + 86400
  };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url: String(url), init, body });
    if (String(url).endsWith("/v1/journal/lease")) {
      const canonical = JSON.stringify(command);
      const digestBytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
      const payloadSha = Array.from(digestBytes, value => value.toString(16).padStart(2, "0")).join("");
      const leased = {
        ...command,
        payload_sha256: payloadSha,
        sequence: 1,
        status: "leased",
        lease_id: body.lease_id,
        lease_until: now + 60,
        attempts: 1
      };
      return new Response(JSON.stringify({ lease_id: body.lease_id, commands: [leased] }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    return new Response(JSON.stringify({ command_id: body.command_id, status: "pending", duplicate: false }), {
      status: 202, headers: { "content-type": "application/json" }
    });
  };
  try {
    const env = {
      D1_JOURNAL_ENABLED: "true",
      D1_JOURNAL_URL: "https://ingest.blueski.top",
      D1_JOURNAL_ACCESS_CLIENT_ID: "ci-client-id",
      D1_JOURNAL_ACCESS_CLIENT_SECRET: "ci-client-secret",
      D1_JOURNAL_HMAC_KEY: "j".repeat(64)
    };
    const accepted = await submitD1JournalCommand(env, command);
    assert.equal(accepted.status, "pending");
    assert.equal(calls[0].body.encrypted_refresh_token, command.encrypted_refresh_token);
    assert.equal(calls[0].body.blogs, undefined, "encrypted grant recovery must not include Blogger content");
    const lease = await leaseD1JournalCommands(env, 10);
    assert.equal(lease.commands[0].encrypted_refresh_token, command.encrypted_refresh_token);
    assert.equal(await verifyD1JournalPayloadDigest(lease.commands[0]), true);
    await assert.rejects(() => submitD1JournalCommand(env, {
      ...command,
      command_id: "bloggergrant_command_987654321",
      encrypted_refresh_token: "too-short"
    }), /d1_journal_command_invalid/);
    assert.equal(calls.length, 2, "invalid ciphertext must be rejected before VPS submission");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Blogger sync replay revalidates the verified grant, exact member ownership and public eligibility", () => {
  const start = worker.indexOf('if(command.operation==="blogger.blog.sync.v1")');
  const end = worker.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like', start);
  assert.ok(start >= 0 && end > start, "Blogger sync replay branch must exist");
  const replay = worker.slice(start, end);
  for (const value of [
    "command.google_sub",
    "command.blog_id",
    "blogger_onboarding b JOIN oauth_credentials c",
    "b.google_identity_verified_at IS NOT NULL",
    "c.encrypted_refresh_token IS NOT NULL",
    "upper(cb.role) IN ('ADMIN','AUTHOR')",
    "COALESCE(pc.is_private,0)",
    "blogger_sync_replay_deferred",
    'acknowledgeD1JournalCommand(e,command.command_id,lease.lease_id,"applied")'
  ]) has(replay, value);
  has(client, '"blogger.blog.sync.v1"');
});

test("public feed reports exact D1 read exhaustion to the VPS without weakening feed privacy", () => {
  has(worker, 'classifyD1QuotaFailure(error)==="rows_read"');
  has(worker, 'reportD1QuotaFailure(e,"d1.rows_read")');
  has(worker, 'code:"D1_READ_QUOTA_EXHAUSTED"');
  has(worker, "COALESCE(c.is_private,0)=0");
  has(worker, "upper(cb.role) IN ('ADMIN','AUTHOR')");
});

test("VPS public snapshot primitives remain isolated until privacy and revocation invalidation is proven", () => {
  for (const value of [
    '"/v1/continuity/public-snapshots/put"',
    '"/v1/continuity/public-snapshots/get"',
    'scope: "public-posts"',
    'expires_at: createdAt + 300',
    'public_feed_snapshot_too_large',
    '300 * 1024'
  ]) has(client, value);
  assert.doesNotMatch(worker, /getPublicFeedSnapshot|putPublicFeedSnapshot|VPS_PUBLIC_SNAPSHOT/,
    "Do not serve cached feed bodies from the VPS until privacy, deletion and moderation invalidation are durable and acknowledged");
  has(worker, 'cacheUrl.searchParams.set("generation",String(generation))');
  has(worker, 'caches.default.match(generationCacheKey)');
  has(worker, 'if(!generationRow)return json({error:"The public feed generation is not initialized. Apply the isolated public-feed generation migration before serving community posts.",code:"PUBLIC_FEED_GENERATION_UNAVAILABLE"},503)');
  has(worker, 'code:"PUBLIC_FEED_SCHEMA_UNAVAILABLE"');
  has(worker, 'COALESCE(c.is_private,0)=0');
  has(worker, "upper(cb.role) IN ('ADMIN','AUTHOR')");
  has(worker, '"cloudflare-cdn-cache-control":"no-store"');
  has(worker, '"x-testagram-cache":"GENERATION_HIT"');
});

test("account bootstrap reports the precise session-validation or D1 lookup stage without bypassing revocation", () => {
  for (const stage of [
    "bearer_stateless_token_verify",
    "bearer_stateless_revocation_lookup",
    "mobile_session_lookup",
    "web_stateless_token_verify",
    "web_stateless_revocation_lookup",
    "web_legacy_session_signature",
    "web_legacy_session_lookup"
  ]) has(worker, stage);
  has(worker, "current(r,e,stage=>{accountStage=stage})");
  has(worker, "auth_session_revocations");
  assert.doesNotMatch(worker, /getPublicFeedSnapshot\(e,.*me\.id|VPS.*account.*snapshot/i,
    "Account and revocation reads must remain Main/D1-authoritative");
});

test("public snapshot client uses Access-authenticated private journal requests and treats misses as misses", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    if (String(url).endsWith("/public-snapshots/get") && calls.length === 3) {
      return new Response(JSON.stringify({ error: "public_snapshot_not_found" }), {
        status: 404, headers: { "content-type": "application/json" }
      });
    }
    if (String(url).endsWith("/public-snapshots/get")) {
      return new Response(JSON.stringify({
        scope: "public-posts", key: "public-posts:v1:20:1",
        created_at: 1000, expires_at: 1300, payload: { feed: { entry: [] } }
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ stored: true, key: "public-posts:v1:20:1", scope: "public-posts" }), {
      status: 202, headers: { "content-type": "application/json" }
    });
  };
  try {
    const env = {
      D1_JOURNAL_ENABLED: "true",
      D1_JOURNAL_URL: "https://ingest.blueski.top",
      D1_JOURNAL_ACCESS_CLIENT_ID: "ci-client-id",
      D1_JOURNAL_ACCESS_CLIENT_SECRET: "ci-client-secret",
      D1_JOURNAL_HMAC_KEY: "j".repeat(64)
    };
    const payload = { feed: { entry: [] } };
    await putPublicFeedSnapshot(env, "public-posts:v1:20:1", payload, 1000000);
    const got = await getPublicFeedSnapshot(env, "public-posts:v1:20:1", 1001000);
    assert.deepEqual(got, { feed: { entry: [] } });
    assert.equal(calls[0].body.scope, "public-posts");
    assert.equal(calls[1].body.key, "public-posts:v1:20:1");
    assert.equal(await getPublicFeedSnapshot(env, "public-posts:v1:20:1", 1001000), null);
    assert.equal(calls.length, 3);
    assert.ok(calls.every(call => call.init.method === "POST" && call.init.redirect === "manual"));
    assert.ok(calls.every(call => call.init.headers["CF-Access-Client-Id"] === "ci-client-id" && call.init.headers["CF-Access-Client-Secret"] === "ci-client-secret"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("replay verifies payload, actor, visibility, idempotency and commits before acknowledgement", () => {
  const start = worker.indexOf("async function replayD1Journal");
  const end = worker.indexOf("async function communityQuestionVisibleTo");
  assert.ok(start >= 0 && end > start, "replay function boundaries found");
  const replay = worker.slice(start, end);
  for (const value of ["verifyD1JournalPayloadDigest", "SELECT id FROM users WHERE id=?", "checkSocialPostVisibility", "d1_journal_applied_commands", "SELECT payload_sha256,notify_like FROM d1_journal_applied_commands", "A command whose D1 ledger already committed must finish its notification", "NOT EXISTS(SELECT 1 FROM reactions", "await e.DB.batch([", "notifyPostOwner(e,command.actor_id", 'acknowledgeD1JournalCommand(e,command.command_id,lease.lease_id,"applied")']) has(replay, value);
  const reactionReplay = replay.slice(replay.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like'));
  assert.ok(reactionReplay.indexOf("SELECT payload_sha256,notify_like") < reactionReplay.indexOf("if(command.expires_at<=now)"), "reaction ledger is checked before expiry and permission checks");
  const bloggerReplay = replay.slice(replay.indexOf('if(command.operation==="blogger.blogs.reconcile.v1")'), replay.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like'));
  assert.ok(bloggerReplay.indexOf("await admitServiceEvent") < bloggerReplay.indexOf('acknowledgeD1JournalCommand(e,command.command_id,lease.lease_id,"applied")'), "Blogger event and D1 mutation commit before journal acknowledgment");
  assert.ok(reactionReplay.indexOf("await e.DB.batch([") < reactionReplay.indexOf("notifyPostOwner(e,command.actor_id"), "reaction mutation commits before notification and acknowledgment");
});

test("Blogger journal replay requires the same user's previously verified Google grant", () => {
  const start = worker.indexOf('if(command.operation==="blogger.blogs.reconcile.v1")');
  const end = worker.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like', start);
  const replay = worker.slice(start, end);
  for (const value of [
    "JOIN oauth_credentials c ON c.user_id=b.user_id",
    "b.google_sub IS NOT NULL",
    "b.google_identity_verified_at IS NOT NULL",
    "c.encrypted_refresh_token IS NOT NULL",
    '"verified_blogger_grant_unavailable"'
  ]) has(replay, value);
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

test("Instabox wake acknowledgement accepts the queue's ten-digit request identity", () => {
  has(worker, "/^wake_(\\d{10})$/.exec(payload.request_id)");
  const match = /^wake_(\d{10})$/.exec("wake_1800000000");
  assert.equal(match?.[1], "1800000000");
  assert.equal(/^wake_(\d{10})$/.test("wake_180000000"), false);
});

test("Instabox wake acknowledgement accepts the queue's ten-digit request identity", () => {
  has(worker, "/^wake_(\\d{10})$/.exec(payload.request_id)");
  const match = /^wake_(\d{10})$/.exec("wake_1800000000");
  assert.equal(match?.[1], "1800000000");
  assert.equal(/^wake_(\d{10})$/.test("wake_180000000"), false);
});