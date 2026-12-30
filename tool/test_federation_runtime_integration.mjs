import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { webcrypto } from "node:crypto";
import { handleFederationRequest, handleFederationRelayRequest, dispatchFederationJobs, consumeFederationDeliveryQueueBatch, publishLocalReply, deleteLocalReply } from "../worker/federation.ts";
import { signHttpRequest, signHttpMessageRequest, verifyHttpSignature } from "@testagram/federation";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

class SQLiteD1Statement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  run() {
    const result = this.database.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes || 0) } };
  }
}
class SQLiteD1 {
  constructor(schema) {
    this.database = new DatabaseSync(":memory:");
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(schema);
    this.batchCalls = 0;
    this.batchSizes = [];
  }
  prepare(sql) { return new SQLiteD1Statement(this.database, sql); }
  batch(statements) {
    this.batchCalls += 1;
    this.batchSizes.push(statements.length);
    this.database.exec("BEGIN");
    try {
      const results = statements.map(statement => statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
  close() { this.database.close(); }
}

function toPem(bytes, label) {
  const base64 = Buffer.from(bytes).toString("base64").match(/.{1,64}/g).join("\n");
  return "-----BEGIN " + label + "-----\n" + base64 + "\n-----END " + label + "-----";
}
async function generateKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"]
  );
  return {
    publicKeyPem: toPem(await crypto.subtle.exportKey("spki", pair.publicKey), "PUBLIC KEY"),
    privateKeyPem: toPem(await crypto.subtle.exportKey("pkcs8", pair.privateKey), "PRIVATE KEY")
  };
}
async function signedInboundActivity(url, activity, keyId, privateKeyPem) {
  const body = JSON.stringify(activity);
  const bodyBytes = new TextEncoder().encode(body);
  const signature = await signHttpRequest({ url, method: "POST", bodyBytes, keyId, privateKeyPem });
  assert.ok(signature.digest, "inbound activity signature must include a body digest");
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/activity+json",
      date: signature.date,
      digest: signature.digest,
      signature: signature.signature
    },
    body
  });
}
async function signedRelayRequest(url, method, body, env, nonce) {
  const bytes = new TextEncoder().encode(body || "");
  const digest = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const canonical = [method.toUpperCase(), new URL(url).pathname, timestamp, nonce, digest].join("\n");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.FEDERATION_RELAY_HMAC_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical))).toString("hex");
  return new Request(url, {
    method,
    headers: {
      "CF-Access-Client-Id": env.FEDERATION_RELAY_ACCESS_CLIENT_ID,
      "CF-Access-Client-Secret": env.FEDERATION_RELAY_ACCESS_CLIENT_SECRET,
      "X-Testagram-Timestamp": timestamp,
      "X-Testagram-Nonce": nonce,
      "X-Testagram-Signature": signature,
      "content-type": "application/json"
    },
    body: method === "POST" ? (body || "") : undefined
  });
}
async function json(response, label) {
  const body = await response.text();
  try { return JSON.parse(body); }
  catch { throw new Error(label + " did not return JSON: HTTP " + response.status + " " + body.slice(0, 200)); }
}

async function main() {
  const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../worker/migrations/20261228_federation_relay_lease_fence.sql", import.meta.url), "utf8");
  const nonceMigration = readFileSync(new URL("../worker/migrations/20261228_federation_relay_nonce_ledger.sql", import.meta.url), "utf8");
  const legacyDb = new DatabaseSync(":memory:");
  legacyDb.exec("CREATE TABLE federation_delivery_jobs(id TEXT PRIMARY KEY,status TEXT NOT NULL)");
  legacyDb.exec(migration);
  const migratedColumns = legacyDb.prepare("PRAGMA table_info(federation_delivery_jobs)").all().map(column => column.name);
  assert.ok(["relay_job_id","relay_lease_token","relay_lease_expires_at"].every(name => migratedColumns.includes(name)),
    "isolated relay lease migration must add all three fencing columns to the existing outbox table");
  assert.ok(legacyDb.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_federation_delivery_relay_lease'").get(),
    "isolated relay lease migration must add its expiry/status lookup index");
  assert.ok(legacyDb.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_federation_delivery_relay_job_id'").get(),
    "isolated relay lease migration must uniquely index relay job identifiers");
  legacyDb.close();
  const nonceDb = new DatabaseSync(":memory:");
  nonceDb.exec(nonceMigration);
  const nonceColumns = nonceDb.prepare("PRAGMA table_info(federation_relay_request_nonces)").all().map(column => column.name);
  assert.ok(["nonce_hash","expires_at","created_at"].every(name => nonceColumns.includes(name)),
    "signed federation relay nonce migration must create the durable replay ledger");
  assert.ok(nonceDb.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_federation_relay_request_nonces_expiry'").get(),
    "signed federation relay nonce migration must index expiry cleanup");
  nonceDb.close();
  const DB = new SQLiteD1(schema);
  const previousFetch = globalThis.fetch;
  const apiOrigin = "https://api.testagram.social";
  const publicOrigin = "https://testagram.site";
  const localUserId = "localuser123";
  const localActorUrl = apiOrigin + "/ap/actors/" + localUserId;
  const localInboxUrl = localActorUrl + "/inbox";
  const remoteActorUrl = "https://remote.social/users/alice";
  const remoteInboxUrl = "https://remote.social/inbox";
  const bloggerRemoteActorUrl = "https://blogger-remote.social/users/alice";
  const bloggerRemoteInboxUrl = "https://blogger-remote.social/inbox";
  const relayFallbackInboxUrl = "https://relay-fallback.social/inbox";
  const remoteKeyId = remoteActorUrl + "#main-key";
  const localKeys = await generateKeys();
  const remoteKeys = await generateKeys();
  const queueWakeMessages = [];
  let queueUnavailable = false;
  const env = {
    DB, FEDERATION_ORIGIN: apiOrigin, APP_ORIGIN: "https://blueski.top", PUBLIC_HANDLE_ORIGIN: publicOrigin,
    FEDERATION_RELAY_HMAC_KEY: "federation-relay-test-secret-0123456789abcdef",
    FEDERATION_RELAY_ACCESS_CLIENT_ID: "relay-access-id",
    FEDERATION_RELAY_ACCESS_CLIENT_SECRET: "relay-access-secret",
    VIDEO_INGEST_HMAC_KEY: "different-video-ingest-secret-0123456789",
    VIDEO_INGEST_ACCESS_CLIENT_ID: "different-video-access-id",
    VIDEO_INGEST_ACCESS_CLIENT_SECRET: "different-video-access-secret",
    FEDERATION_DELIVERY_QUEUE: {
      send: async message => {
        if (queueUnavailable) throw new Error("queue unavailable");
        queueWakeMessages.push(message);
      }
    }
  };
  let currentUserId = localUserId;
  const services = {
    current: async () => ({ id: currentUserId }),
    encrypt: async value => "encrypted:" + value,
    decrypt: async value => {
      assert.equal(value, "encrypted-local-private-key");
      return localKeys.privateKeyPem;
    },
    accessToken: async userId => {
      assert.equal(userId, localUserId, "Blogger publishing must use the connected owner's token only");
      return "blogger-test-access-token";
    },
    rateLimit: async () => false,
    notify: async () => {},
    invalidateFeedEngagementCounts: async () => {}
  };

  const seedAccountSql = "INSERT INTO federation_accounts(user_id,enabled,actor_url,public_key_pem,private_key_encrypted,key_id,accept_follow_requests) VALUES(?,1,?,?,?,?,1)";
  DB.prepare("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)")
    .bind(localUserId, "google-sub-local", "local@example.test", 1, "Local Testagram Actor").run();
  DB.prepare("INSERT INTO social_profiles(user_id,blogger_profile_url,username,bio) VALUES(?,?,?,?)")
    .bind(localUserId, "https://www.blogger.com/profile/localuser123", "localuser", "Federation lifecycle fixture").run();
  DB.prepare("INSERT INTO member_profile_controls(user_id,is_private) VALUES(?,0)").bind(localUserId).run();
  DB.prepare(seedAccountSql)
    .bind(localUserId, localActorUrl, localKeys.publicKeyPem, "encrypted-local-private-key", localActorUrl + "#main-key").run();

  // Signed relay envelopes keep inbox/body/signatures transient and persist only a nonce hash plus delivery status.
  const relayApiOrigin = "https://" + "api." + "blueski.top";
  const relayDeliveryId = "relay-delivery-fixture";
  const relayJobId = "relay-job-fixture-20261228";
  const relayLeaseToken = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const relayActivityId = localActorUrl + "/activities/relay-fixture";
  const relayActivity = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: relayActivityId,
    type: "Create",
    actor: localActorUrl,
    object: { id: localActorUrl + "/posts/relay-fixture", type: "Note", content: "relay integration fixture" }
  };
  DB.prepare("INSERT INTO federation_delivery_jobs(id,local_user_id,activity_id,inbox_url,payload_json,status,attempts,next_attempt_at,relay_job_id,relay_lease_token,relay_lease_expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .bind(relayDeliveryId, localUserId, relayActivityId, remoteInboxUrl, JSON.stringify(relayActivity), "sending", 1, 0, relayJobId, relayLeaseToken, Math.floor(Date.now()/1000)+90).run();
  const relayExecutionURL = relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/execution";
  const relayExecutionRequest = await signedRelayRequest(relayExecutionURL, "GET", "", env, "relay-execution-nonce-0123456789");
  const relayExecutionResponse = await handleFederationRelayRequest(relayExecutionRequest, env, async value => {
    assert.equal(value, "encrypted-local-private-key");
    return localKeys.privateKeyPem;
  });
  assert.equal(relayExecutionResponse.status, 200, "active D1 relay lease must return a signed transient envelope");
  const relayEnvelope = await json(relayExecutionResponse, "relay execution envelope");
  assert.equal(relayEnvelope.lease_token, relayLeaseToken);
  assert.equal(relayEnvelope.delivery_id, relayDeliveryId);
  assert.equal(relayEnvelope.attempt, 0);
  assert.ok(Date.parse(relayEnvelope.lease_expires_at) > Date.now(), "execution envelope must carry the live D1 lease deadline");
  assert.ok(Date.parse(relayEnvelope.lease_expires_at) <= Date.now() + 90_000, "execution envelope deadline must not exceed the 90-second Main lease");
  assert.equal(relayEnvelope.inbox_url, remoteInboxUrl);
  assert.ok(relayEnvelope.headers.signature && relayEnvelope.headers.digest);
  assert.ok(relayEnvelope.fallback_headers.signature && relayEnvelope.fallback_headers["signature-input"]);
  assert.equal(relayEnvelope.body, JSON.stringify(relayActivity));
  assert.ok(!JSON.stringify(relayEnvelope).includes("PRIVATE KEY"), "execution envelope must never disclose private signing key");
  const replayedExecutionRequest = await signedRelayRequest(relayExecutionURL, "GET", "", env, "relay-execution-nonce-0123456789");
  const replayedRelayExecution = await handleFederationRelayRequest(replayedExecutionRequest, env, async () => localKeys.privateKeyPem);
  assert.equal(replayedRelayExecution.status, 401, "signed relay nonce must be single-use");

  const oversizedRelayAck = await handleFederationRelayRequest(new Request(
    relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/ack",
    { method: "POST", headers: { "content-type": "application/json", "content-length": "16385" }, body: "x".repeat(16 * 1024 + 1) }
  ), env, async () => localKeys.privateKeyPem);
  assert.equal(oversizedRelayAck.status, 413, "relay endpoint must reject oversized bodies before buffering or authentication");
  const wrongContentTypeAck = await handleFederationRelayRequest(new Request(
    relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/ack",
    { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }
  ), env, async () => localKeys.privateKeyPem);
  assert.equal(wrongContentTypeAck.status, 415, "relay acknowledgments must require JSON content type");
  const jsonpContentTypeAck = await handleFederationRelayRequest(new Request(
    relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/ack",
    { method: "POST", headers: { "content-type": "application/jsonp" }, body: "{}" }
  ), env, async () => localKeys.privateKeyPem);
  assert.equal(jsonpContentTypeAck.status, 415, "JSONP must not pass the exact JSON media-type check");

  const relayAck = {
    version: 1,
    job_id: relayJobId,
    delivery_id: relayDeliveryId,
    idempotency_key: "federation:" + relayDeliveryId,
    lease_token: relayLeaseToken,
    outcome: "delivered",
    attempt: 0,
    acknowledged_at: new Date().toISOString(),
    http_status: 202
  };
  const relayAckBody = JSON.stringify(relayAck);
  const relayAckRequest = await signedRelayRequest(relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/ack", "POST", relayAckBody, env, "relay-ack-nonce-0123456789");
  const relayAckResponse = await handleFederationRelayRequest(relayAckRequest, env, async () => localKeys.privateKeyPem);
  assert.equal(relayAckResponse.status, 204, "valid relay acknowledgment must durably commit in D1");
  const relayCommitted = DB.prepare("SELECT status,last_status,relay_lease_expires_at FROM federation_delivery_jobs WHERE id=?").bind(relayDeliveryId).first();
  assert.equal(relayCommitted.status, "delivered");
  assert.equal(relayCommitted.last_status, 202);
  assert.equal(relayCommitted.relay_lease_expires_at, null);
  const duplicateAckRequest = await signedRelayRequest(relayApiOrigin + "/v1/relay/jobs/" + relayJobId + "/ack", "POST", relayAckBody, env, "relay-ack-duplicate-nonce-0123");
  const duplicateAckResponse = await handleFederationRelayRequest(duplicateAckRequest, env, async () => localKeys.privateKeyPem);
  assert.equal(duplicateAckResponse.status, 204, "durably committed acknowledgment must be idempotent");

  const expiredDeliveryId = relayDeliveryId + "-expired";
  const expiredRelayJobId = relayJobId + "-expired";
  const expiredLeaseToken = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
  DB.prepare("INSERT INTO federation_delivery_jobs(id,local_user_id,activity_id,inbox_url,payload_json,status,attempts,next_attempt_at,relay_job_id,relay_lease_token,relay_lease_expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .bind(expiredDeliveryId, localUserId, relayActivityId + "-expired", remoteInboxUrl, JSON.stringify({ ...relayActivity, id: relayActivityId + "-expired" }), "sending", 1, 0, expiredRelayJobId, expiredLeaseToken, Math.floor(Date.now()/1000)+90).run();
  const expiredAck = {
    version: 1,
    job_id: expiredRelayJobId,
    delivery_id: expiredDeliveryId,
    idempotency_key: "federation:" + expiredDeliveryId,
    lease_token: expiredLeaseToken,
    outcome: "expired",
    attempt: 0,
    acknowledged_at: new Date().toISOString()
  };
  const expiredAckResponse = await handleFederationRelayRequest(
    await signedRelayRequest(relayApiOrigin + "/v1/relay/jobs/" + expiredRelayJobId + "/ack", "POST", JSON.stringify(expiredAck), env, "relay-expired-ack-nonce-0123"),
    env,
    async () => localKeys.privateKeyPem
  );
  assert.equal(expiredAckResponse.status, 204, "relay must durably report an execution lease that is too close to expiry");
  const expiredCommitted = DB.prepare("SELECT status,next_attempt_at,relay_lease_expires_at FROM federation_delivery_jobs WHERE id=?").bind(expiredDeliveryId).first();
  assert.equal(expiredCommitted.status, "retry");
  assert.ok(expiredCommitted.next_attempt_at >= Math.floor(Date.now()/1000)+30, "expired relay execution must return to Main's bounded retry schedule");
  assert.equal(expiredCommitted.relay_lease_expires_at, null);

  // First-time activation must be safe under duplicate taps/retries. Both
  // concurrent requests must converge on one immutable actor and one keypair.
  const activationUserId = "activationuser2";
  DB.prepare("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)")
    .bind(activationUserId, "google-sub-activation", "activation@example.test", 1, "Activation Fixture").run();
  DB.prepare("INSERT INTO social_profiles(user_id,blogger_profile_url,username,bio) VALUES(?,?,?,?)")
    .bind(activationUserId, "https://www.blogger.com/profile/activationuser2", "activationuser", "Activation fixture").run();
  DB.prepare("INSERT INTO member_profile_controls(user_id,is_private) VALUES(?,0)").bind(activationUserId).run();
  currentUserId = activationUserId;
  const invalidJson = await handleFederationRequest(new Request(apiOrigin + "/api/federation/settings", {
    method:"POST", headers:{"content-type":"application/json"}, body:"{"
  }), env, services);
  assert.equal(invalidJson.status,400,"malformed settings JSON must be a client error, not HTTP 500");
  const activationRequest = () => handleFederationRequest(new Request(apiOrigin + "/api/federation/settings", {
    method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({enabled:true})
  }), env, services);
  const activationResponses = await Promise.all([activationRequest(),activationRequest()]);
  assert.deepEqual(activationResponses.map(response=>response.status),[200,200]);
  const activationBodies = await Promise.all(activationResponses.map(response=>response.json()));
  assert.ok(activationBodies.every(body=>body.enabled===true));
  assert.equal(activationBodies[0].actorUrl,activationBodies[1].actorUrl,"concurrent activation must preserve one actor URL");
  assert.ok(activationBodies.every(body=>!JSON.stringify(body).includes("PRIVATE KEY")),"private signing keys must never leave the Worker");
  assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_accounts WHERE user_id=?").bind(activationUserId).first().total,1,
    "concurrent first-time activation must create exactly one federation account");
  currentUserId = localUserId;

  const remoteActor = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: remoteActorUrl,
    type: "Person",
    preferredUsername: "alice",
    name: "Alice Remote",
    inbox: remoteInboxUrl,
    endpoints: { sharedInbox: remoteInboxUrl },
    publicKey: { id: remoteKeyId, owner: remoteActorUrl, publicKeyPem: remoteKeys.publicKeyPem },
    url: "https://remote.social/@alice"
  };
  const deliveries = [];
  const relayOffers = [];
  const deliveryStatuses = [];
  let relayHealthUnavailable = false;
  let authorizedActorFetches = 0;
  let bloggerPostContent = "<p>Creator-owned Blogger post</p>";
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    const method = String(init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));

    if (url.startsWith("https://cloudflare-dns.com/dns-query?")) {
      const recordType = new URL(url).searchParams.get("type");
      const answer = recordType === "AAAA"
        ? [{ type: 28, data: "2606:4700:4700::1111", TTL: 30 }]
        : [{ type: 1, data: "93.184.216.34", TTL: 30 }];
      return new Response(JSON.stringify({ Status: 0, Answer: answer }), {
        status: 200, headers: { "content-type": "application/dns-json" }
      });
    }

    if (url.startsWith("https://www.googleapis.com/blogger/v3/blogs/") && method === "GET") {
      assert.equal(headers.get("authorization"), "Bearer blogger-test-access-token",
        "Blogger API reads must use the authenticated creator's OAuth grant");
      if (url.endsWith("/123456?view=ADMIN")) {
        return new Response(JSON.stringify({ id: "123456", isPrivate: false }),
          { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url.endsWith("/posts/987654?fetchBody=true")) {
        return new Response(JSON.stringify({
          id: "987654",
          url: "https://localuser.blogspot.com/2026/12/local-post.html",
          status: "LIVE",
          published: "2026-12-30T11:00:00Z",
          content: bloggerPostContent,
          labels: ["blueski"]
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url.endsWith("/223344?view=ADMIN")) {
        return new Response(JSON.stringify({ id: "223344", isPrivate: false }),
          { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url.endsWith("/posts/998877?fetchBody=true")) {
        return new Response(JSON.stringify({
          id: "998877",
          url: "https://localuser.blogspot.com/2026/12/local-post.html",
          status: "LIVE",
          published: "2026-12-30T11:00:00Z",
          content: bloggerPostContent,
          labels: ["blueski"]
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new Error("Unexpected Blogger API request: " + url);
    }

    if (new URL(url).hostname === "ingest.blueski.top" && new URL(url).pathname === "/v1/relay/healthz" && method === "GET") {
      assert.ok(headers.has("CF-Access-Client-Id") && headers.has("CF-Access-Client-Secret"), "relay health probe must use dedicated Cloudflare Access credentials");
      assert.ok(headers.has("X-Testagram-Nonce") && headers.has("X-Testagram-Signature"), "relay health probe must be HMAC signed and nonce-bound");
      const healthTimestamp = headers.get("X-Testagram-Timestamp");
      const healthNonce = headers.get("X-Testagram-Nonce");
      const emptyDigest = Buffer.from(await crypto.subtle.digest("SHA-256", new Uint8Array())).toString("hex");
      const healthCanonical = ["GET", "/v1/relay/healthz", healthTimestamp, healthNonce, emptyDigest].join("\n");
      const healthKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.FEDERATION_RELAY_HMAC_KEY),
        { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const expectedHealthSignature = Buffer.from(await crypto.subtle.sign("HMAC", healthKey, new TextEncoder().encode(healthCanonical))).toString("hex");
      assert.equal(headers.get("X-Testagram-Signature"), expectedHealthSignature, "relay health probe HMAC must bind method, path, timestamp, nonce and empty-body digest");
      assert.equal(init.body, undefined, "relay health probe must not send a request body");
      if (relayHealthUnavailable) throw new Error("Instabox is asleep");
      return new Response(JSON.stringify({ ok: true, capacity: { records_available: 200, bytes_available: 60000000 } }),
        { status: 200, headers: { "content-type": "application/json" } });
    }

    if (new URL(url).hostname === "ingest.blueski.top" && new URL(url).pathname === "/v1/relay/jobs" && method === "POST") {
      assert.ok(headers.has("CF-Access-Client-Id") && headers.has("CF-Access-Client-Secret"), "relay offer must use Cloudflare Access service credentials");
      assert.ok(headers.has("X-Testagram-Signature"), "relay offer must be HMAC signed");
      const raw = typeof init.body === "string" ? init.body : new TextDecoder().decode(init.body);
      const offer = JSON.parse(raw);
      assert.deepEqual(Object.keys(offer).sort(), ["activity_id","attempt","created_at","delivery_id","expires_at","id","idempotency_key","lease_token","version"]);
      assert.ok(/^[a-f0-9]{64}$/.test(offer.lease_token));
      assert.ok(!("inbox_url" in offer) && !("body" in offer) && !("payload" in offer), "relay offer must contain metadata only");
      relayOffers.push(offer);
      return new Response(null, { status: 202 });
    }

    if (new URL(url).pathname === "/.well-known/webfinger") {
      assert.ok((headers.get("accept") || "").includes("application/jrd+json"),
        "outbound WebFinger lookup must request RFC 7033 JRD");
      const resource = new URL(url).searchParams.get("resource");
      return new Response(JSON.stringify({
        subject: resource,
        links: [{ rel: "self", type: "application/activity+json", href: remoteActorUrl }]
      }), { headers: { "content-type": "application/jrd+json" } });
    }

    if (url === remoteActorUrl && method === "GET") {
      assert.ok((headers.get("accept") || "").includes("application/activity+json"),
        "remote actor dereference must negotiate ActivityPub JSON");
      // Simulate a Mastodon server rejecting legacy GET signatures and requiring RFC 9421.
      if (!headers.has("signature-input")) return new Response(null, { status: 401 });
      assert.ok(headers.has("signature"), "remote actor fetch must use the local authorized-fetch identity");
      assert.equal(headers.has("content-digest"), false, "RFC 9421 GET must not send a synthetic Content-Digest");
      const request = new Request(url, { method: "GET", headers });
      const verified = await verifyHttpSignature({ request, bodyBytes: new Uint8Array(), publicKeyPem: localKeys.publicKeyPem });
      assert.equal(verified.valid, true, "digest-free RFC 9421 authorized remote actor fetch signature must verify");
      assert.equal(verified.actorId, localActorUrl);
      authorizedActorFetches += 1;
      return new Response(JSON.stringify(remoteActor), { headers: { "content-type": "application/activity+json" } });
    }

    if ((url === remoteInboxUrl || url === relayFallbackInboxUrl || url === bloggerRemoteInboxUrl) && method === "POST") {
      const body = typeof init.body === "string" ? init.body : await input.clone().text();
      const modern = headers.has("signature-input");
      if (modern) assert.ok(headers.has("content-digest"), "RFC 9421 POST must cover Content-Digest");
      const request = new Request(url, { method: "POST", headers, body });
      const verified = await verifyHttpSignature({
        request,
        bodyBytes: new TextEncoder().encode(body),
        publicKeyPem: localKeys.publicKeyPem
      });
      assert.equal(verified.valid, true, "outbound ActivityPub delivery signature must verify");
      assert.equal(verified.actorId, localActorUrl);
      const status = deliveryStatuses.shift() ?? 202;
      if (status >= 200 && status < 300) deliveries.push(JSON.parse(body));
      return new Response(null, { status });
    }
    throw new Error("Unexpected federated network request: " + method + " " + url);
  };

  try {
    // Local discovery and representation negotiation against D1-shaped SQLite state.
    for (const handle of ["localuser@" + new URL(apiOrigin).hostname, "localuser@" + new URL(publicOrigin).hostname]) {
      const webfingerUrl = new URL("/.well-known/webfinger", apiOrigin);
      webfingerUrl.searchParams.set("resource", "acct:" + handle);
      const response = await handleFederationRequest(new Request(webfingerUrl), env, services);
      assert.equal(response.status, 200);
      const jrd = await json(response, "local WebFinger");
      assert.equal(jrd.subject, "acct:" + handle, "JRD subject must preserve the requested identity host");
      assert.equal(response.headers.get("content-type"), "application/jrd+json");
      assert.equal(response.headers.get("vary"), "rel");
      assert.equal(jrd.links.find(link => link.rel === "self").href, localActorUrl);
    }

    const actorResponse = await handleFederationRequest(new Request(localActorUrl, {
      headers: { accept: 'application/ld+json; profile="https://www.w3.org/ns/activitystreams"' }
    }), env, services);
    assert.equal(actorResponse.status, 200);
    assert.match(actorResponse.headers.get("content-type") || "", /application\/ld\+json/i);
    assert.equal(actorResponse.headers.get("vary"), "Accept");

    const inboxGet = await handleFederationRequest(new Request(localInboxUrl), env, services);
    assert.equal(inboxGet.status, 405);
    assert.equal(inboxGet.headers.get("allow"), "POST");

    const nodeInfoDiscovery = await handleFederationRequest(new Request(apiOrigin + "/.well-known/nodeinfo"), env, services);
    assert.equal(nodeInfoDiscovery.status, 200);
    const nodeInfoLink = (await json(nodeInfoDiscovery, "NodeInfo discovery")).links.find(link =>
      link.rel === "http://nodeinfo.diaspora.software/ns/schema/2.0");
    assert.ok(nodeInfoLink);
    const nodeInfoResponse = await handleFederationRequest(new Request(nodeInfoLink.href), env, services);
    assert.equal(nodeInfoResponse.status, 200);
    const nodeInfo = await json(nodeInfoResponse, "NodeInfo 2.0");
    assert.equal(nodeInfo.software.name, "testagram");
    assert.equal(nodeInfo.openRegistrations, true);
    // Two local users are seeded in this integration fixture: the primary
    // federation actor and the independent first-activation concurrency actor.
    assert.equal(nodeInfo.usage.users.total, 2);
    assert.equal(nodeInfo.usage.localPosts, 0);

    // Invalid inbox traffic is rejected before resolution or database persistence.
    const beforeInvalid = DB.prepare("SELECT COUNT(*) AS total FROM federation_activities").first().total;
    const invalidType = await handleFederationRequest(new Request(localInboxUrl, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "Follow" })
    }), env, services);
    assert.equal(invalidType.status, 415);
    const unsigned = await handleFederationRequest(new Request(localInboxUrl, {
      method: "POST", headers: { "content-type": "application/activity+json" },
      body: JSON.stringify({ "@context": "https://www.w3.org/ns/activitystreams", id: "https://remote.social/activities/unsigned", type: "Follow", actor: remoteActorUrl, object: localActorUrl })
    }), env, services);
    assert.equal(unsigned.status, 401);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_activities").first().total, beforeInvalid);

    // Earlier relay expiry fixtures may have emitted their own durable retry wake.
    // Measure the Follow enqueue delta rather than assuming the queue starts empty.
    const queueWakeMessagesBeforeFollow = queueWakeMessages.length;

    // Inbound signed Follow -> accepted local follow row -> signed outbound Accept delivery.
    const inboundFollow = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/follow-1",
      type: "Follow",
      actor: remoteActorUrl,
      object: localActorUrl,
      to: [localActorUrl]
    };
    const inbound = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundFollow, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(inbound.status, 202);
    assert.equal((await json(inbound, "inbound Follow")).received, true);
    const inboundFollowRow = DB.prepare("SELECT status,inbox_url FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='inbound'")
      .bind(localUserId, remoteActorUrl).first();
    assert.equal(inboundFollowRow.status, "accepted");
    assert.equal(inboundFollowRow.inbox_url, remoteInboxUrl);
    assert.equal(queueWakeMessages.length, queueWakeMessagesBeforeFollow + 1, "a newly committed D1 delivery must emit exactly one additional queue wake hint");
    assert.deepEqual(queueWakeMessages[0], { kind: "federation.delivery.wake", version: 1 },
      "queue messages must contain only a versioned wake hint, never activity or recipient data");

    const duplicate = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundFollow, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(duplicate.status, 202);
    assert.equal((await json(duplicate, "duplicate Follow")).duplicate, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_delivery_jobs WHERE json_extract(payload_json, ?) = ?").bind("$.type", "Accept").first().total, 1,
      "duplicate inbound Follow must not enqueue another Accept");
    assert.equal(queueWakeMessages.length, queueWakeMessagesBeforeFollow + 1, "duplicate activity delivery must not emit a second queue wake");

    // An active optional relay lease fences the ordinary direct dispatcher.
    // The lease is durable in D1; sleeping/unavailable relay fallback is handled
    // by the Main lease coordinator, not by the five-minute stale-sending sweep.
    DB.prepare("UPDATE federation_delivery_jobs SET relay_job_id=?,relay_lease_token=?,relay_lease_expires_at=? WHERE json_extract(payload_json,'$.type')='Accept'")
      .bind("relay-job-fixture","fence-token-fixture",Math.floor(Date.now()/1000)+600).run();
    const deliveriesBeforeLeaseCheck = deliveries.length;
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const leasedAccept = DB.prepare("SELECT status,attempts,relay_job_id,relay_lease_token FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Accept'").first();
    assert.equal(leasedAccept.status,"pending","active relay lease must prevent direct claim");
    assert.equal(leasedAccept.attempts,0,"active relay lease must not consume a direct attempt");
    assert.equal(leasedAccept.relay_job_id,"relay-job-fixture");
    assert.equal(leasedAccept.relay_lease_token,"fence-token-fixture");
    assert.equal(deliveries.length,deliveriesBeforeLeaseCheck,"active relay lease must not cause a racing second POST");
    DB.prepare("UPDATE federation_delivery_jobs SET relay_job_id=NULL,relay_lease_token=NULL,relay_lease_expires_at=NULL WHERE json_extract(payload_json,'$.type')='Accept'").run();

    // Force the legacy POST attempt to fail so the Worker must retry with RFC 9421.
    deliveryStatuses.push(401, 202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    let acceptJob = DB.prepare("SELECT status,attempts,last_status FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Accept'").first();
    assert.equal(acceptJob.status, "delivered");
    assert.equal(acceptJob.attempts, 1);
    assert.equal(acceptJob.last_status, 202);
    assert.equal(deliveries.filter(activity => activity.type === "Accept").length, 1);

    // Queue-outage behavior must be measured independently of earlier relay retry wakes.
    const queueWakeMessagesBeforeOutage = queueWakeMessages.length;
    // Outbound Follow -> retry after a remote 503 -> successful retry -> inbound signed Accept.
    queueUnavailable = true;
    const outboundFollowResponse = await handleFederationRequest(new Request(apiOrigin + "/api/federation/follow", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actorUrl: "alice@remote.social" })
    }), env, services);
    queueUnavailable = false;
    assert.equal(outboundFollowResponse.status, 202);
    assert.equal(queueWakeMessages.length, queueWakeMessagesBeforeOutage, "a queue outage must not emit a wake hint, lose the D1 outbox row or fail local follow");
    const outboundFollowRow = DB.prepare("SELECT status,follow_activity_json,inbox_url FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound'")
      .bind(localUserId, remoteActorUrl).first();
    assert.equal(outboundFollowRow.status, "pending");
    const originalOutboundFollow = JSON.parse(outboundFollowRow.follow_activity_json);

    deliveryStatuses.push(503);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    let followJob = DB.prepare("SELECT status,attempts,last_status FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Follow'").first();
    assert.equal(followJob.status, "retry");
    assert.equal(followJob.attempts, 1);
    assert.equal(followJob.last_status, 503);

    DB.prepare("UPDATE federation_delivery_jobs SET next_attempt_at=0 WHERE json_extract(payload_json,'$.type')='Follow'").run();
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    followJob = DB.prepare("SELECT status,attempts,last_status FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Follow'").first();
    assert.equal(followJob.status, "delivered");
    assert.equal(followJob.attempts, 2);
    assert.equal(followJob.last_status, 202);

    const remoteAccept = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/accept-1",
      type: "Accept",
      actor: remoteActorUrl,
      object: originalOutboundFollow,
      to: [localActorUrl]
    };
    const acceptResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteAccept, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(acceptResponse.status, 202);
    assert.equal(DB.prepare("SELECT status FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound'")
      .bind(localUserId, remoteActorUrl).first().status, "accepted");

    // Signed remote Create -> Update -> visibility downgrade -> Delete lifecycle.
    // This is a remote-to-local ingestion path, separate from the outbound delivery queue.
    const PUBLIC = "https://www.w3.org/ns/activitystreams#Public";
    const remoteNoteId = "https://remote.social/notes/post-1";
    const remoteNote = {
      id: remoteNoteId,
      type: "Note",
      attributedTo: remoteActorUrl,
      content: "<p>Remote hello from Alice on the Fediverse <script>window.pwned=true</script><a href=\"javascript:alert(1)\">unsafe</a></p>",
      published: "2026-12-14T10:00:00Z",
      url: "https://remote.social/@alice/1",
      to: [PUBLIC],
      cc: [],
      attachment: [],
      tag: []
    };
    const remoteCreate = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/create-post-1",
      type: "Create",
      actor: remoteActorUrl,
      object: remoteNote,
      to: [PUBLIC]
    };
    const createResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteCreate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(createResponse.status, 202);
    assert.equal((await json(createResponse, "signed inbound Create")).received, true);
    let importedNote = DB.prepare("SELECT actor_url,attributed_to,content_html,content_text,canonical_url,visibility,deleted FROM federation_objects WHERE object_id=?")
      .bind(remoteNoteId).first();
    assert.equal(importedNote.actor_url, remoteActorUrl);
    assert.equal(importedNote.attributed_to, remoteActorUrl);
    assert.equal(importedNote.visibility, "public");
    assert.equal(importedNote.deleted, 0);
    assert.equal(importedNote.canonical_url, "https://remote.social/@alice/1");
    assert.doesNotMatch(importedNote.content_html, /<script|javascript:/i, "remote HTML must be sanitized before it reaches the feed");
    assert.doesNotMatch(importedNote.content_text, /window\.pwned|javascript:/i);
    const duplicateCreate = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteCreate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal((await json(duplicateCreate, "duplicate Create")).duplicate, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_objects WHERE object_id=?").bind(remoteNoteId).first().total, 1);

    // The public discovery API must enforce authentication and its scoped rate
    // limit, then return bounded pagination over accepted public remote follows.
    const unauthenticatedDiscovery = await handleFederationRequest(
      new Request(apiOrigin + "/api/federation/discovery?limit=1&offset=0"),
      env,
      { ...services, current: async () => null }
    );
    assert.equal(unauthenticatedDiscovery.status, 401);
    const rateLimitedDiscovery = await handleFederationRequest(
      new Request(apiOrigin + "/api/federation/discovery?limit=1&offset=0"),
      env,
      { ...services, rateLimitScoped: async () => true }
    );
    assert.equal(rateLimitedDiscovery.status, 429);

    const secondRemoteNote = {
      ...remoteNote,
      id: "https://remote.social/notes/post-2",
      content: "<p>A second public remote post proves discovery pagination works.</p>",
      published: "2026-12-14T10:01:00Z",
      url: "https://remote.social/@alice/2"
    };
    const secondRemoteCreate = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/create-post-2",
      type: "Create",
      actor: remoteActorUrl,
      object: secondRemoteNote,
      to: [PUBLIC]
    };
    const secondCreateResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, secondRemoteCreate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(secondCreateResponse.status, 202);
    const discoveryResponse = await handleFederationRequest(
      new Request(apiOrigin + "/api/federation/discovery?limit=1&offset=0"),
      env, services
    );
    assert.equal(discoveryResponse.status, 200);
    const discoveryBody = await json(discoveryResponse, "authenticated federated discovery");
    assert.equal(discoveryBody.posts.length, 1);
    assert.equal(discoveryBody.limit, 1);
    assert.equal(discoveryBody.offset, 0);
    assert.equal(discoveryBody.hasMore, true);
    assert.equal(discoveryBody.nextOffset, 1);
    assert.equal(discoveryBody.posts[0].source, "federation");
    assert.equal(discoveryBody.posts[0].attachments.every(item => item.storage === "remote-reference" && item.importRequired === false), true);

    const updatedNote = {
      ...remoteNote,
      content: "<p>Updated remote content</p>",
      url: "https://remote.social/@alice/1-updated",
      published: "2026-12-14T10:05:00Z"
    };
    const remoteUpdate = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/update-post-1",
      type: "Update",
      actor: remoteActorUrl,
      object: updatedNote,
      to: [PUBLIC]
    };
    const updateResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteUpdate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(updateResponse.status, 202, "signed inbound Update must be accepted");
    importedNote = DB.prepare("SELECT content_html,canonical_url,visibility,deleted FROM federation_objects WHERE object_id=?").bind(remoteNoteId).first();
    assert.match(importedNote.content_html, /Updated remote content/);
    assert.equal(importedNote.canonical_url, "https://remote.social/@alice/1-updated");
    assert.equal(importedNote.visibility, "public");
    assert.equal(importedNote.deleted, 0);

    const restrictedUpdate = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/update-private-post-1",
      type: "Update",
      actor: remoteActorUrl,
      object: {
        ...updatedNote,
        content: "<p>Followers-only material</p>",
        to: [remoteActorUrl],
        cc: [remoteActorUrl + "/followers"]
      },
      to: [remoteActorUrl]
    };
    const restrictedResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, restrictedUpdate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(restrictedResponse.status, 202, "signed inbound visibility downgrade Update must be accepted");
    importedNote = DB.prepare("SELECT content_html,content_text,attachments_json,visibility,deleted FROM federation_objects WHERE object_id=?").bind(remoteNoteId).first();
    assert.equal(importedNote.visibility, "followers");
    assert.equal(importedNote.content_html, "", "followers-only updates must be removed from public feed content");
    assert.equal(importedNote.content_text, "");
    assert.equal(importedNote.attachments_json, "[]");
    assert.equal(importedNote.deleted, 0);

    const remoteDelete = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/delete-post-1",
      type: "Delete",
      actor: remoteActorUrl,
      object: remoteNoteId
    };
    const deleteResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteDelete, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(deleteResponse.status, 202, "signed remote Delete must be accepted");
    importedNote = DB.prepare("SELECT content_html,content_text,attachments_json,visibility,deleted FROM federation_objects WHERE object_id=?").bind(remoteNoteId).first();
    assert.equal(importedNote.deleted, 1);
    assert.equal(importedNote.content_html, "");
    assert.equal(importedNote.content_text, "");
    assert.equal(importedNote.attachments_json, "[]");

    // Original Testagram-native publication must federate as Create, then Update
    // the same ActivityPub Note ID when the member edits the source post.
    const nativePostKey = "https://testagram.social/posts/native-post-1";
    DB.prepare("INSERT INTO testagram_native_posts(id,post_key,owner_id,title,content_html,published_at,status,idempotency_key,payload_hash) VALUES(?,?,?,?,?,?,'published',?,?)")
      .bind("native-post-1", nativePostKey, localUserId, "Native post", "<p>First version</p>", "2026-12-14T10:00:00Z", "native-post-1", "native-post-hash").run();
    const publishNative = await handleFederationRequest(new Request(apiOrigin + "/api/federation/publish", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ postKey: nativePostKey })
    }), env, services);
    assert.equal(publishNative.status, 201, await publishNative.clone().text());
    const publishedNative = await json(publishNative, "native post federation publish");
    assert.equal(publishedNative.published, true);
    assert.ok(DB.batchCalls >= 1, "follower delivery jobs must be enqueued through D1 batch operations");
    assert.ok(DB.batchSizes.some(size => size === 1), "the one-recipient fixture should use one batched insert");
    const nativeObjectId = publishedNative.objectId;
    const nativeCreateJob = DB.prepare("SELECT payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Create' AND json_extract(payload_json,'$.object.id')=?")
      .bind(nativeObjectId).first();
    assert.ok(nativeCreateJob, "native post publication must enqueue a signed ActivityPub Create");
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    assert.equal(deliveries.filter(activity => activity.type === "Create" && activity.object?.id === nativeObjectId).length, 1);
    const deliveredNativeCreate = deliveries.find(activity => activity.type === "Create" && activity.object?.id === nativeObjectId);
    assert.equal(deliveredNativeCreate.actor, localActorUrl);
    assert.equal(deliveredNativeCreate.object.attributedTo, localActorUrl);
    assert.deepEqual(deliveredNativeCreate.object.cc, [localActorUrl + "/followers"]);

    DB.prepare("UPDATE testagram_native_posts SET content_html=?,updated_at=CURRENT_TIMESTAMP WHERE post_key=? AND owner_id=?")
      .bind("<p>Edited native post</p>", nativePostKey, localUserId).run();
    const updateNative = await handleFederationRequest(new Request(apiOrigin + "/api/federation/publish", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ postKey: nativePostKey })
    }), env, services);
    assert.equal(updateNative.status, 201);
    const updatedNative = await json(updateNative, "native post federation Update");
    assert.equal(updatedNative.updated, true);
    assert.equal(updatedNative.objectId, nativeObjectId, "editing a federated post must preserve its ActivityPub Note ID");
    const nativeUpdateJob = DB.prepare("SELECT payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Update' AND json_extract(payload_json,'$.object.id')=?")
      .bind(nativeObjectId).first();
    assert.ok(nativeUpdateJob, "editing a native post must enqueue an ActivityPub Update");
    assert.match(JSON.parse(nativeUpdateJob.payload_json).object.content, /Edited native post/);
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    assert.equal(deliveries.filter(activity => activity.type === "Update" && activity.object?.id === nativeObjectId).length, 1);
    const deliveredNativeUpdate = deliveries.find(activity => activity.type === "Update" && activity.object?.id === nativeObjectId);
    assert.equal(deliveredNativeUpdate.actor, localActorUrl);
    assert.equal(deliveredNativeUpdate.object.attributedTo, localActorUrl);

    // Inbound Like/Announce and their Undo activities are actor-scoped, idempotent,
    // and reconcile only the local post whose stable ActivityPub object ID was addressed.
    const inboundLike = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/like-native-1",
      type: "Like",
      actor: remoteActorUrl,
      object: nativeObjectId,
      to: [localActorUrl]
    };
    const likeResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundLike, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(likeResponse.status, 202);
    assert.equal((await json(likeResponse, "inbound Like")).received, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 1);
    const duplicateLike = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundLike, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal((await json(duplicateLike, "duplicate Like")).received, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 1, "duplicate Like must not inflate engagement counts");

    const inboundAnnounce = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/announce-native-1",
      type: "Announce",
      actor: remoteActorUrl,
      object: nativeObjectId,
      to: [PUBLIC]
    };
    const announceResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundAnnounce, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(announceResponse.status, 202);
    assert.equal((await json(announceResponse, "inbound Announce")).received, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_local_announces WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 1);
    const duplicateAnnounce = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, inboundAnnounce, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal((await json(duplicateAnnounce, "duplicate Announce")).received, true);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_local_announces WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 1, "duplicate Announce must not inflate repost counts");

    const undoLike = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/undo-like-native-1",
      type: "Undo",
      actor: remoteActorUrl,
      object: inboundLike,
      to: [localActorUrl]
    };
    const undoLikeResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, undoLike, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(undoLikeResponse.status, 202);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 0, "Undo Like must remove only the originating actor's reaction");

    const undoAnnounce = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/undo-announce-native-1",
      type: "Undo",
      actor: remoteActorUrl,
      object: inboundAnnounce,
      to: [localActorUrl]
    };
    const undoAnnounceResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, undoAnnounce, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(undoAnnounceResponse.status, 202);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_local_announces WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 0, "Undo Announce must remove only the originating actor's boost");

    // A local block suppresses subsequent remote reactions and boosts.
    DB.prepare("INSERT INTO federation_remote_blocks(local_user_id,actor_url) VALUES(?,?)")
      .bind(localUserId, remoteActorUrl).run();
    const blockedLike = { ...inboundLike, id: "https://remote.social/activities/like-native-blocked" };
    await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, blockedLike, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    const blockedAnnounce = { ...inboundAnnounce, id: "https://remote.social/activities/announce-native-blocked" };
    await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, blockedAnnounce, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 0, "blocked remote actor must not add Likes");
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_local_announces WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 0, "blocked remote actor must not add Announce boosts");
    DB.prepare("DELETE FROM federation_remote_blocks WHERE local_user_id=? AND actor_url=?")
      .bind(localUserId, remoteActorUrl).run();

    // Five accepted/retried delivery attempts exhaust the per-domain window.
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_domain_delivery_attempts").first().total, 5, "five accepted/retried deliveries must exhaust the rolling per-domain window");
    DB.prepare("DELETE FROM federation_domain_delivery_attempts").run();

    // Create a separate public remote object for outgoing interactions; the earlier
    // remoteNote was intentionally deleted to verify Delete propagation.
    const interactionNoteId = "https://remote.social/notes/interaction-target-1";
    const interactionCreate = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/create-interaction-target-1",
      type: "Create",
      actor: remoteActorUrl,
      object: {
        id: interactionNoteId, type: "Note", attributedTo: remoteActorUrl,
        content: "<p>Public interaction target</p>", published: "2026-12-14T12:00:00Z",
        url: "https://remote.social/@alice/interaction-target-1", to: [PUBLIC], cc: [], attachment: [], tag: []
      },
      to: [PUBLIC]
    };
    const interactionCreateResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, interactionCreate, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(interactionCreateResponse.status, 202);
    assert.equal(DB.prepare("SELECT visibility,deleted FROM federation_objects WHERE object_id=?")
      .bind(interactionNoteId).first().visibility, "public");

    // Outbound Like/Announce delivery and local Undo use the same signed,
    // retryable delivery queue as Follow, Create, Update and Delete.
    for (const type of ["Like", "Announce"]) {
      const interactionResponse = await handleFederationRequest(new Request(apiOrigin + "/api/federation/interactions", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ objectId: interactionNoteId, type })
      }), env, services);
      assert.equal(interactionResponse.status, 200);
      const interactionBody = await json(interactionResponse, "outbound " + type);
      assert.equal(interactionBody.active, true);
      assert.equal(interactionBody.queued, true);
      deliveryStatuses.push(202);
      await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
      const sentInteraction = deliveries.find(activity => activity.type === type && activity.object === interactionNoteId);
      assert.ok(sentInteraction, "outbound " + type + " must reach the followed remote actor inbox");
      assert.equal(sentInteraction.actor, localActorUrl);

      const undoResponse = await handleFederationRequest(new Request(apiOrigin + "/api/federation/interactions", {
        method: "DELETE", headers: { "content-type": "application/json" },
        body: JSON.stringify({ objectId: interactionNoteId, type })
      }), env, services);
      assert.equal(undoResponse.status, 200);
      const undoBody = await json(undoResponse, "outbound Undo " + type);
      assert.equal(undoBody.active, false);
      assert.equal(undoBody.queued, true);
      deliveryStatuses.push(202);
      await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
      const sentUndo = deliveries.find(activity => activity.type === "Undo" && activity.object?.id === sentInteraction.id);
      assert.ok(sentUndo, "outbound Undo " + type + " must reference the exact original activity");
      assert.equal(sentUndo.actor, localActorUrl);
    }

    // Outbound local reply Create and Delete must use the same verified actor,
    // recipient queue, signing and retry pipeline as ordinary federation delivery.
    const localPostKey = "https://localuser.blogspot.com/2026/12/local-1.html";
    let localPostObjectId = "";
    DB.prepare("INSERT INTO connected_blogs(blog_id,user_id,name,url) VALUES(?,?,?,?)")
      .bind("123456", localUserId, "Local Blogger", "https://localuser.blogspot.com").run();
    DB.prepare("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)")
      .bind(localPostKey, localUserId, "123456", "987654", "Local post").run();

    // A transient post-persistence notification failure must not poison ActivityPub deduplication.
    // The remote object insert is idempotent; retrying the same signed Create must finish processing.
    const retryNoteId = "https://remote.social/notes/retry-reply-1";
    const retryActivity = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/create-retry-reply-1",
      type: "Create",
      actor: remoteActorUrl,
      object: {
        id: retryNoteId,
        type: "Note",
        attributedTo: remoteActorUrl,
        content: "<p>A remote reply whose notification is retried safely.</p>",
        published: "2026-12-14T10:06:00Z",
        url: "https://remote.social/@alice/replies/1",
        inReplyTo: localPostKey,
        to: [PUBLIC],
        cc: [],
        attachment: [],
        tag: []
      },
      to: [PUBLIC]
    };
    let notificationAttempts = 0;
    let firstProcessingError = null;
    try {
      await handleFederationRequest(
        await signedInboundActivity(localInboxUrl, retryActivity, remoteKeyId, remoteKeys.privateKeyPem),
        env,
        { ...services, notify: async () => { notificationAttempts += 1; if (notificationAttempts === 1) throw new Error("transient notification failure"); } }
      );
    } catch (error) { firstProcessingError = error; }
    assert.ok(firstProcessingError, "the injected transient notification failure must surface");
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_activities WHERE activity_id=?")
      .bind(remoteActorUrl + "\n" + retryActivity.id).first().total, 0,
      "failed processing must release the actor-scoped activity deduplication key");
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_objects WHERE object_id=?")
      .bind(retryNoteId).first().total, 1,
      "the first attempt may persist the remote object before a downstream notification failure");
    const retriedCreate = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, retryActivity, remoteKeyId, remoteKeys.privateKeyPem),
      env,
      { ...services, notify: async () => { notificationAttempts += 1; } }
    );
    assert.equal(retriedCreate.status, 202);
    assert.equal(notificationAttempts, 2, "retry must finish the failed downstream notification");
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_activities WHERE activity_id=?")
      .bind(remoteActorUrl + "\n" + retryActivity.id).first().total, 1);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_objects WHERE object_id=?")
      .bind(retryNoteId).first().total, 1, "retry must not duplicate the remote object");
    const duplicateRetriedCreate = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, retryActivity, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal((await json(duplicateRetriedCreate, "duplicate retried Create")).duplicate, true);

    // The four Like/Announce/Undo deliveries consume the refreshed domain budget window.
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_domain_delivery_attempts").first().total, 4);
    // Reset its rolling budget so the real Blogger-to-ActivityPub publish tests delivery, not rate-limit exhaustion.
    DB.prepare("DELETE FROM federation_domain_delivery_attempts").run();

    // End-to-end source handoff: the signed-in creator's owned Blogger post is re-read
    // from Blogger, converted to one stable ActivityPub object and queued for the accepted remote follower.
    const bloggerPublish = await handleFederationRequest(new Request(apiOrigin + "/api/federation/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postKey: localPostKey })
    }), env, services);
    assert.equal(bloggerPublish.status, 201, "owned public Blogger post must be accepted for explicit federation sharing");
    const bloggerPublishBody = await json(bloggerPublish, "Blogger federation publish");
    assert.equal(bloggerPublishBody.published, true);
    assert.ok(bloggerPublishBody.recipientsQueued > 0, "published Blogger post must queue delivery to an accepted remote follower");
    localPostObjectId = bloggerPublishBody.objectId;
    const localPublishedObject = DB.prepare("SELECT user_id,post_key,canonical_url,content_html,activity_json FROM federation_local_objects WHERE object_id=?")
      .bind(localPostObjectId).first();
    assert.equal(localPublishedObject.user_id, localUserId);
    assert.equal(localPublishedObject.post_key, localPostKey);
    assert.equal(localPublishedObject.canonical_url, "https://localuser.blogspot.com/2026/12/local-post.html");
    assert.match(localPublishedObject.content_html, /Creator-owned Blogger post/);
    const bloggerCreateJob = DB.prepare("SELECT id,status,payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Create' AND json_extract(payload_json,'$.object.id')=?")
      .bind(localPostObjectId).first();
    assert.equal(bloggerCreateJob.status, "pending");
    const bloggerCreateActivity = JSON.parse(bloggerCreateJob.payload_json);
    assert.equal(bloggerCreateActivity.actor, localActorUrl);
    assert.equal(bloggerCreateActivity.object.attributedTo, localActorUrl);
    assert.equal(bloggerCreateActivity.object.url, "https://localuser.blogspot.com/2026/12/local-post.html");
    const savedDeliveryStatuses = deliveryStatuses.splice(0);
    deliveryStatuses.push(202);
    try {
      await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    } finally {
      deliveryStatuses.splice(0, deliveryStatuses.length, ...savedDeliveryStatuses);
    }
    assert.ok(deliveries.some(activity => activity.type === "Create" && activity.object?.id === localPostObjectId),
      "the actual Blogger-authored Create must reach the accepted remote follower inbox");
    assert.equal(DB.prepare("SELECT status FROM federation_delivery_jobs WHERE id=?").bind(bloggerCreateJob.id).first()?.status, "delivered");

    // Remote Create/Update/Delete lifecycle below exercises the reverse direction into Blueski's D1 feed store.
    const remoteReplyResponse = await handleFederationRequest(new Request(apiOrigin + "/api/federation/replies", {
      method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({objectId:interactionNoteId,content:"A native reply from Testagram"})
    }), env, services);
    assert.equal(remoteReplyResponse.status,202,"a followed public remote object must accept a native reply");
    const remoteReplyBody = await json(remoteReplyResponse,"remote ActivityPub reply");
    assert.equal(remoteReplyBody.published,true);
    assert.equal(remoteReplyBody.queued,true);
    const remoteReplyRow = DB.prepare("SELECT object_id,post_key,activity_json FROM federation_local_replies WHERE id=?")
      .bind(remoteReplyBody.replyId).first();
    const remoteReplyActivity = JSON.parse(remoteReplyRow.activity_json);
    assert.equal(remoteReplyRow.post_key,interactionNoteId,"remote replies must remain attached to their root remote object");
    assert.equal(remoteReplyActivity.actor,localActorUrl);
    assert.equal(remoteReplyActivity.object.inReplyTo,interactionNoteId);
    assert.equal(remoteReplyActivity.object.attributedTo,localActorUrl);
    assert.equal(remoteReplyActivity.object.to[0],PUBLIC);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_local_replies WHERE post_key=?").bind(interactionNoteId).first().total,1);
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const deliveredRemoteReply = deliveries.find(activity => activity.type==="Create" && activity.object?.inReplyTo===interactionNoteId);
    assert.ok(deliveredRemoteReply,"native remote reply Create must be signed and delivered to the originating thread");
    assert.equal(deliveredRemoteReply.object.id,remoteReplyRow.object_id);
    const remoteReplyDelete = await deleteLocalReply(env,localUserId,remoteReplyBody.replyId);
    assert.equal(remoteReplyDelete.deleted,true);
    assert.equal(remoteReplyDelete.federated,true,"deleting a remote reply must notify its originating thread participants");
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    assert.ok(deliveries.some(activity=>activity.type==="Delete"&&activity.object===remoteReplyRow.object_id),
      "remote reply deletion must be delivered to the originating thread");
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_local_replies WHERE post_key=?").bind(interactionNoteId).first().total,0);

    const publishedReply = await publishLocalReply(env, localUserId, "local-comment-1", localPostKey, "A federated reply");
    assert.equal(publishedReply.published, true);
    const queuedCreate = DB.prepare("SELECT status,payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Create' AND json_extract(payload_json,'$.object.inReplyTo')=?").bind(localPostObjectId).first();
    assert.equal(queuedCreate.status, "pending");
    const outboundCreate = JSON.parse(queuedCreate.payload_json);
    assert.equal(outboundCreate.actor, localActorUrl);
    assert.equal(outboundCreate.object.attributedTo, localActorUrl);
    assert.equal(outboundCreate.object.inReplyTo, localPostObjectId);
    assert.deepEqual(outboundCreate.object.to, [PUBLIC]);

    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const deliveredReply = deliveries.find(activity => activity.type === "Create" && activity.object?.id === JSON.parse(queuedCreate.payload_json).object.id);
    assert.ok(deliveredReply, "the queued reply Create must reach the remote inbox; delivered activities: " + JSON.stringify(deliveries));
    assert.equal(deliveredReply.object.inReplyTo, localPostObjectId, "the delivered reply must retain its exact ActivityPub parent object ID");
    const deletedReply = await deleteLocalReply(env, localUserId, "local-comment-1");
    assert.equal(deletedReply.deleted, true);
    assert.equal(deletedReply.federated, true);
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    assert.ok(deliveries.some(activity => activity.type === "Delete" && activity.object === JSON.parse(queuedCreate.payload_json).object.id), "local Blogger reply Delete must be delivered without confusing it with the earlier remote-thread reply Delete");
    assert.equal(DB.prepare("SELECT 1 FROM federation_local_replies WHERE id=?").bind("local-comment-1").first(), null);

    // Remote Undo of inbound Follow and local unfollow both persist and deliver correctly.
    const remoteUndo = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/undo-follow-1",
      type: "Undo",
      actor: remoteActorUrl,
      object: inboundFollow,
      to: [localActorUrl]
    };
    const undoInboundResponse = await handleFederationRequest(
      await signedInboundActivity(localInboxUrl, remoteUndo, remoteKeyId, remoteKeys.privateKeyPem),
      env, services
    );
    assert.equal(undoInboundResponse.status, 202);
    assert.equal(DB.prepare("SELECT status FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='inbound'")
      .bind(localUserId, remoteActorUrl).first().status, "undone");

    const localUnfollow = await handleFederationRequest(new Request(apiOrigin + "/api/federation/follow", {
      method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ actorUrl: remoteActorUrl })
    }), env, services);
    assert.equal(localUnfollow.status, 200);
    assert.equal(DB.prepare("SELECT 1 FROM federation_follows WHERE local_user_id=? AND remote_actor_url=? AND direction='outbound'")
      .bind(localUserId, remoteActorUrl).first(), null);

    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    // The per-domain rolling budget may defer this final Follow Undo. Verify it
    // remains durable and retryable, then simulate expiry of the isolated test
    // window and prove the exact revocation is delivered on the next sweep.
    const unfollowUndoJob = DB.prepare("SELECT id,status,attempts,last_error FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Undo' AND json_extract(payload_json,'$.object.type')='Follow' AND json_extract(payload_json,'$.actor')=? ORDER BY rowid DESC LIMIT 1").bind(localActorUrl).first();
    assert.ok(unfollowUndoJob, "local unfollow must persist its outbound Follow Undo");
    assert.equal(unfollowUndoJob.status, "retry", "domain throttling must defer rather than lose the revocation");
    assert.match(unfollowUndoJob.last_error || "", /delivery budget/i);
    assert.equal(unfollowUndoJob.attempts, 0, "a budget deferral is not a network attempt");
    DB.prepare("UPDATE federation_domain_delivery_attempts SET attempted_at=0").run();
    DB.prepare("UPDATE federation_delivery_jobs SET next_attempt_at=0 WHERE id=? AND status='retry'").bind(unfollowUndoJob.id).run();
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const undoJob = DB.prepare("SELECT status,attempts,last_status FROM federation_delivery_jobs WHERE id=?").bind(unfollowUndoJob.id).first();
    assert.equal(undoJob.status, "delivered");
    assert.equal(undoJob.attempts, 1);
    assert.equal(undoJob.last_status, 202);

    // Verify an actual Worker inbox request signed with Ed25519 RFC 9421,
    // using the same actor-key lookup and ownership checks as RSA signatures.
    const ed25519Pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    const ed25519PublicPem = toPem(await crypto.subtle.exportKey("spki", ed25519Pair.publicKey), "PUBLIC KEY");
    const ed25519PrivatePem = toPem(await crypto.subtle.exportKey("pkcs8", ed25519Pair.privateKey), "PRIVATE KEY");
    const ed25519KeyId = remoteActorUrl + "#ed25519-key";
    remoteActor.publicKey = { id: ed25519KeyId, owner: remoteActorUrl, publicKeyPem: ed25519PublicPem };
    DB.prepare("UPDATE federation_remote_actors SET public_key_id=?,public_key_pem=?,fetched_at=CURRENT_TIMESTAMP WHERE actor_url=?")
      .bind(ed25519KeyId, ed25519PublicPem, remoteActorUrl).run();
    const ed25519Like = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/ed25519-like-native-1",
      type: "Like",
      actor: remoteActorUrl,
      object: nativeObjectId,
      to: [localActorUrl]
    };
    const ed25519Body = JSON.stringify(ed25519Like);
    const ed25519BodyBytes = new TextEncoder().encode(ed25519Body);
    const ed25519Signature = await signHttpMessageRequest({
      url: localInboxUrl, method: "POST", bodyBytes: ed25519BodyBytes,
      keyId: ed25519KeyId, privateKeyPem: ed25519PrivatePem, algorithm: "ed25519"
    });
    const ed25519Response = await handleFederationRequest(new Request(localInboxUrl, {
      method: "POST",
      headers: {
        "content-type": "application/activity+json",
        "content-digest": ed25519Signature.contentDigest,
        "signature-input": ed25519Signature.signatureInput,
        "signature": ed25519Signature.signature
      },
      body: ed25519Body
    }), env, services);
    assert.equal(ed25519Response.status, 202);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 1, "Ed25519 signed Like must be accepted by the Worker inbox");

    const ed25519Undo = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: "https://remote.social/activities/ed25519-undo-like-native-1",
      type: "Undo",
      actor: remoteActorUrl,
      object: ed25519Like,
      to: [localActorUrl]
    };
    const ed25519UndoBody = JSON.stringify(ed25519Undo);
    const ed25519UndoBytes = new TextEncoder().encode(ed25519UndoBody);
    const ed25519UndoSignature = await signHttpMessageRequest({
      url: localInboxUrl, method: "POST", bodyBytes: ed25519UndoBytes,
      keyId: ed25519KeyId, privateKeyPem: ed25519PrivatePem, algorithm: "ed25519"
    });
    const ed25519UndoResponse = await handleFederationRequest(new Request(localInboxUrl, {
      method: "POST",
      headers: {
        "content-type": "application/activity+json",
        "content-digest": ed25519UndoSignature.contentDigest,
        "signature-input": ed25519UndoSignature.signatureInput,
        "signature": ed25519UndoSignature.signature
      },
      body: ed25519UndoBody
    }), env, services);
    assert.equal(ed25519UndoResponse.status, 202);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_remote_likes WHERE actor_url=? AND object_id=?")
      .bind(remoteActorUrl, nativeObjectId).first().total, 0, "Ed25519 signed Undo must remove the originating actor's Like");

    assert.deepEqual(deliveries.map(activity => activity.type), ["Accept", "Follow", "Create", "Update", "Like", "Undo", "Announce", "Undo", "Create", "Create", "Delete", "Create", "Delete", "Undo"]);
    assert.ok(authorizedActorFetches >= 4, "actor dereferences must use the local authorized-fetch key");
    assert.ok(DB.prepare("SELECT COUNT(*) AS total FROM federation_activities").first().total >= 7);
    assert.equal(DB.prepare("SELECT COUNT(*) AS total FROM federation_delivery_jobs WHERE status='delivered'").first().total, 15);
    const postResetDeliveryReservations = DB.prepare("SELECT COUNT(*) AS total FROM federation_domain_delivery_attempts").first().total;
    assert.ok(postResetDeliveryReservations >= 1 && postResetDeliveryReservations <= 5,
      "post-reset delivery reservations must be present and remain within the five-slot rolling domain budget");

    // Optional relay offers contain metadata only; Main falls back to direct
    // delivery as soon as the short D1 relay lease expires.
    const relayFallbackDeliveryId = "relay-fallback-delivery";
    const relayFallbackActivityId = localActorUrl + "/activities/relay-fallback";
    const relayFallbackActivity = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: relayFallbackActivityId,
      type: "Create",
      actor: localActorUrl,
      object: { id: localActorUrl + "/posts/relay-fallback", type: "Note", content: "fallback fixture" }
    };
    DB.prepare("INSERT INTO federation_delivery_jobs(id,local_user_id,activity_id,inbox_url,payload_json,status,attempts,next_attempt_at) VALUES(?,?,?,?,?,'pending',0,0)")
      .bind(relayFallbackDeliveryId, localUserId, relayFallbackActivityId, relayFallbackInboxUrl, JSON.stringify(relayFallbackActivity)).run();
    env.FEDERATION_RELAY_URL = "https://ingest.blueski.top";
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const relayed = DB.prepare("SELECT status,attempts,relay_job_id,relay_lease_token,relay_lease_expires_at FROM federation_delivery_jobs WHERE id=?")
      .bind(relayFallbackDeliveryId).first();
    assert.equal(relayed.status, "sending");
    assert.equal(relayed.attempts, 1);
    assert.ok(relayed.relay_job_id && /^[a-f0-9]{64}$/.test(relayed.relay_lease_token));
    assert.ok(relayed.relay_lease_expires_at > Math.floor(Date.now()/1000));
    assert.ok(relayOffers.some(offer => offer.activity_id === relayFallbackActivityId));
    assert.equal(deliveries.some(activity => activity.id === relayFallbackActivityId), false, "accepted relay offer must not race a direct POST");

    // If the optional VPS is asleep before an offer begins, Main must not
    // claim a D1 relay lease; it should immediately deliver through the
    // authoritative dispatcher instead of waiting for a lease timeout.
    const sleepingRelayDeliveryId = "relay-sleeping-vps-fallback";
    const sleepingRelayActivityId = localActorUrl + "/activities/relay-sleeping-vps";
    const sleepingRelayActivity = {
      "@context": "https://www.w3.org/ns/activitystreams",
      id: sleepingRelayActivityId,
      type: "Create",
      actor: localActorUrl,
      object: { id: localActorUrl + "/posts/relay-sleeping-vps", type: "Note", content: "sleeping relay fallback fixture" }
    };
    DB.prepare("INSERT INTO federation_delivery_jobs(id,local_user_id,activity_id,inbox_url,payload_json,status,attempts,next_attempt_at) VALUES(?,?,?,?,?,'pending',0,0)")
      .bind(sleepingRelayDeliveryId, localUserId, sleepingRelayActivityId, relayFallbackInboxUrl, JSON.stringify(sleepingRelayActivity)).run();
    const relayOffersBeforeSleep = relayOffers.length;
    relayHealthUnavailable = true;
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    relayHealthUnavailable = false;
    const sleepingFallback = DB.prepare("SELECT status,attempts,relay_job_id,relay_lease_token,relay_lease_expires_at FROM federation_delivery_jobs WHERE id=?")
      .bind(sleepingRelayDeliveryId).first();
    assert.equal(sleepingFallback.status, "delivered", "sleeping Instabox must fall back immediately to Main delivery");
    assert.equal(sleepingFallback.attempts, 1);
    assert.equal(sleepingFallback.relay_job_id, null, "unavailable relay must not leave a relay job ID");
    assert.equal(sleepingFallback.relay_lease_token, null, "unavailable relay must not create a D1 relay lease");
    assert.equal(sleepingFallback.relay_lease_expires_at, null, "unavailable relay must not create a lease deadline");
    assert.equal(relayOffers.length, relayOffersBeforeSleep, "Main must not POST an offer after the preflight health probe fails");
    assert.ok(deliveries.some(activity => activity.id === sleepingRelayActivityId), "Main direct dispatcher must deliver while Instabox sleeps");

    env.FEDERATION_RELAY_URL = "";
    DB.prepare("UPDATE federation_delivery_jobs SET relay_lease_expires_at=? WHERE id=?")
      .bind(Math.floor(Date.now()/1000)-1, relayFallbackDeliveryId).run();
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const fallbackDelivered = DB.prepare("SELECT status,relay_job_id,relay_lease_token,relay_lease_expires_at FROM federation_delivery_jobs WHERE id=?")
      .bind(relayFallbackDeliveryId).first();
    assert.equal(fallbackDelivered.status, "delivered", "expired relay lease must fall back to authoritative Main delivery");
    assert.equal(fallbackDelivered.relay_job_id, null);
    assert.equal(fallbackDelivered.relay_lease_token, null);
    assert.equal(fallbackDelivered.relay_lease_expires_at, null);
    assert.equal(deliveries.some(activity => activity.id === relayFallbackActivityId), true);

    // A creator-owned Blogger post must be re-read through that owner's OAuth grant,
    // then published as ActivityPub Create and updated using the same stable Note ID.
    const bloggerPostKey = "blogger:223344:998877";
    DB.prepare("INSERT INTO federation_remote_actors(actor_url,preferred_username,domain,inbox_url,public_key_id,public_key_pem,display_name) VALUES(?,?,?,?,?,?,?)")
      .bind(bloggerRemoteActorUrl,"alice","blogger-remote.social",bloggerRemoteInboxUrl,bloggerRemoteActorUrl+"#main-key",remoteKeys.publicKeyPem,"Blogger Remote Alice").run();
    DB.prepare("INSERT INTO federation_follows(local_user_id,remote_actor_url,direction,status,inbox_url) VALUES(?,?,'inbound','accepted',?)")
      .bind(localUserId,bloggerRemoteActorUrl,bloggerRemoteInboxUrl).run();
    DB.prepare("INSERT INTO connected_blogs(blog_id,user_id,name,url) VALUES(?,?,?,?)")
      .bind("223344", localUserId, "Local Blogger", "https://localuser.blogspot.com").run();
    DB.prepare("INSERT INTO blogger_post_owners(post_key,owner_id,blog_id,blogger_post_id,title) VALUES(?,?,?,?,?)")
      .bind(bloggerPostKey, localUserId, "223344", "998877", "Creator-owned Blogger post").run();
    const publishBlogger = await handleFederationRequest(new Request(apiOrigin + "/api/federation/publish", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ postKey: bloggerPostKey })
    }), env, services);
    assert.equal(publishBlogger.status, 201, await publishBlogger.clone().text());
    const publishedBlogger = await json(publishBlogger, "creator-owned Blogger post federation publish");
    assert.equal(publishedBlogger.published, true);
    assert.equal(publishedBlogger.mediaStorage, "blogger");
    const bloggerObjectId = publishedBlogger.objectId;
    const creatorOwnedBloggerCreateJob = DB.prepare("SELECT payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Create' AND json_extract(payload_json,'$.object.id')=?")
      .bind(bloggerObjectId).first();
    assert.ok(creatorOwnedBloggerCreateJob, "Blogger publication must enqueue an ActivityPub Create for accepted remote followers");
    const creatorOwnedBloggerCreateActivity = JSON.parse(creatorOwnedBloggerCreateJob.payload_json);
    assert.equal(creatorOwnedBloggerCreateActivity.object.url, "https://localuser.blogspot.com/2026/12/local-post.html");
    assert.match(creatorOwnedBloggerCreateActivity.object.content, /Creator-owned Blogger post/);
    assert.equal(creatorOwnedBloggerCreateActivity.object.attributedTo, localActorUrl);
    deliveryStatuses.push(202);
    await dispatchFederationJobs(env, async () => localKeys.privateKeyPem);
    const bloggerCreateDelivery = DB.prepare("SELECT status FROM federation_delivery_jobs WHERE inbox_url=? AND json_extract(payload_json,'$.type')='Create' AND json_extract(payload_json,'$.object.id')=?")
      .bind(bloggerRemoteInboxUrl,bloggerObjectId).first();
    assert.equal(bloggerCreateDelivery.status,"delivered","creator-owned Blogger post must reach the accepted remote follower");
    const deliveredBloggerCreate = deliveries.find(activity => activity.type === "Create" && activity.object?.id === bloggerObjectId);
    assert.ok(deliveredBloggerCreate, "the signed Blogger Create must be sent to a remote inbox");
    assert.equal(deliveredBloggerCreate.object.url, "https://localuser.blogspot.com/2026/12/local-post.html");

    bloggerPostContent = "<p>Edited creator-owned Blogger post</p>";
    const updateBlogger = await handleFederationRequest(new Request(apiOrigin + "/api/federation/publish", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ postKey: bloggerPostKey })
    }), env, services);
    assert.equal(updateBlogger.status, 201, await updateBlogger.clone().text());
    const updatedBlogger = await json(updateBlogger, "creator-owned Blogger post federation Update");
    assert.equal(updatedBlogger.updated, true);
    assert.equal(updatedBlogger.objectId, bloggerObjectId, "Blogger edits must preserve the original ActivityPub Note ID");
    const bloggerUpdateJob = DB.prepare("SELECT payload_json FROM federation_delivery_jobs WHERE json_extract(payload_json,'$.type')='Update' AND json_extract(payload_json,'$.object.id')=?")
      .bind(bloggerObjectId).first();
    assert.ok(bloggerUpdateJob, "Blogger edits must enqueue an ActivityPub Update");
    assert.match(JSON.parse(bloggerUpdateJob.payload_json).object.content, /Edited creator-owned Blogger post/);
    const bloggerUpdateDelivery = DB.prepare("SELECT status FROM federation_delivery_jobs WHERE inbox_url=? AND json_extract(payload_json,'$.type')='Update' AND json_extract(payload_json,'$.object.id')=?")
      .bind(bloggerRemoteInboxUrl,bloggerObjectId).first();
    assert.ok(bloggerUpdateDelivery, "Blogger edits must enqueue an Update for the accepted remote follower");

    // Queue consumers acknowledge only the versioned wake envelope. The
    // ActivityPub payload and recipient remain in the authoritative D1 outbox.
    const queueConsumerEvents = [];
    const validWake = {
      body: { kind: "federation.delivery.wake", version: 1 },
      ack: () => queueConsumerEvents.push("valid:ack"),
      retry: options => queueConsumerEvents.push("valid:retry:" + options.delaySeconds)
    };
    const invalidWake = {
      body: { kind: "federation.delivery.wake", version: 99 },
      ack: () => queueConsumerEvents.push("invalid-version:ack"),
      retry: options => queueConsumerEvents.push("invalid-version:retry:" + options.delaySeconds)
    };
    const extraFieldWake = {
      body: { kind: "federation.delivery.wake", version: 1, payload: "must-not-be-processed" },
      ack: () => queueConsumerEvents.push("extra-field:ack"),
      retry: options => queueConsumerEvents.push("extra-field:retry:" + options.delaySeconds)
    };
    const queueBatchResult = await consumeFederationDeliveryQueueBatch(
      env, [validWake, invalidWake, extraFieldWake], async () => localKeys.privateKeyPem
    );
    assert.deepEqual(queueConsumerEvents, ["invalid-version:ack", "extra-field:ack", "valid:ack"]);
    assert.deepEqual(queueBatchResult, { accepted: 1, acknowledgedInvalid: 2, retried: 0 });

    const retryEvents = [];
    const brokenQueueMessage = {
      body: { kind: "federation.delivery.wake", version: 1 },
      ack: () => retryEvents.push("ack"),
      retry: options => retryEvents.push("retry:" + options.delaySeconds)
    };
    const brokenD1Env = { ...env, DB: { prepare() { throw new Error("D1 unavailable"); } } };
    const retryResult = await consumeFederationDeliveryQueueBatch(
      brokenD1Env, [brokenQueueMessage], async () => localKeys.privateKeyPem
    );
    assert.deepEqual(retryEvents, ["retry:30"], "D1 outage must retry the queue wake rather than acknowledge it");
    assert.deepEqual(retryResult, { accepted: 1, acknowledgedInvalid: 0, retried: 1 });

    process.stdout.write("PASS local ActivityPub lifecycle: signed inbound Follow/Create/Update/Delete/Like/Announce/Undo, duplicate suppression, blocked actor suppression, sanitized public content, followers-only visibility downgrade, signed Accept, outbound Follow retry, native post Create/stable-ID Update, Like/Announce/Undo delivery, local reply Create/Delete, remote Undo and local unfollow delivery, and Ed25519 inbox verification.\n");
    process.stdout.write("PASS SQLite D1 adapter, WebFinger host binding, NodeInfo 2.0, ActivityPub negotiation and inbox security.\n");
  } finally {
    globalThis.fetch = previousFetch;
    DB.close();
  }
}

main().catch(error => {
  process.stderr.write("FAIL federation runtime lifecycle integration: " + (error instanceof Error ? error.stack || error.message : String(error)) + "\n");
  process.exitCode = 1;
});
