import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import { build } from "esbuild";
import { createStatelessAuthToken } from "../worker/auth-session.ts";
import { deriveAppCryptoSecret } from "../worker/app-crypto-secret.ts";

const root = new URL("../", import.meta.url);
const appCryptoSecret = "dual-route-d1-integration-secret-with-sufficient-entropy";
const userId = "dual-route-publisher";
const blogId = "123456789012345";
const postId = "987654321098765";
const operationKey = "dual-route-operation-key-20270101";
const title = "Dual-route D1 integration";
const body = "<p>One canonical publication across two routes.</p>";
const labels = ["integration", "publishing"];

const base64url = bytes => Buffer.from(bytes).toString("base64url");
async function sha256(value) {
  return base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function encryptRefreshToken(value, env) {
  const raw = await deriveAppCryptoSecret(env, "oauth-token-encryption");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return base64url(new Uint8Array([...iv, ...new Uint8Array(encrypted)]));
}

const [schema, identityMigration, feedMigration, sessionRevocationMigration, eventOutboxMigration] = await Promise.all([
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261227_blogger_onboarding_google_identity_columns.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261231_public_feed_generation.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20270101_auth_session_revocations.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261231_platform_service_event_outbox.sql", import.meta.url), "utf8"),
]);
const bundled = await build({
  entryPoints: [new URL("../worker/index.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  write: false,
  legalComments: "none",
});
const workerModule = await import("data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64"));
const worker = workerModule.default;

test("Main Worker + real D1 serialize direct admission, provider claim and concurrent receipts across both routes", async t => {
  const miniflare = new Miniflare({
    workers: [{
      config: {
        name: "",
        compatibilityDate: "2026-11-01",
        manifest: {
          mainModule: "index.mjs",
          modules: {
            "index.mjs": {
              type: "esm",
              contents: "export default { fetch() { return new Response('D1 fixture ready'); } };",
            },
          },
        },
        env: { DB: { type: "d1", id: "dual-route-publishing-integration" } },
      },
    }],
  });
  t.after(() => miniflare.dispose());

  const db = await miniflare.getD1Database("DB");
  const d1Sql = value => value.replace(/^\s*PRAGMA\b[^;]*;\s*/gmi, "");
  const splitSqlStatements = sql => {
    const statements = [];
    let start = 0;
    let quote = "";
    let lineComment = false;
    let blockComment = false;
    for (let index = 0; index < sql.length; index++) {
      const char = sql[index];
      const nextChar = sql[index + 1];
      if (lineComment) {
        if (char === "\n") lineComment = false;
        continue;
      }
      if (blockComment) {
        if (char === "*" && nextChar === "/") {
          blockComment = false;
          index++;
        }
        continue;
      }
      if (quote) {
        if (char === quote) {
          if (nextChar === quote) index++;
          else quote = "";
        }
        continue;
      }
      if (char === "-" && nextChar === "-") {
        lineComment = true;
        index++;
        continue;
      }
      if (char === "/" && nextChar === "*") {
        blockComment = true;
        index++;
        continue;
      }
      if (char === "'" || char === '"' || char === "`") {
        quote = char;
        continue;
      }
      if (char === "[") {
        quote = "]";
        continue;
      }
      if (char === ";") {
        const statement = sql.slice(start, index + 1);
        const isTrigger = /CREATE\s+TRIGGER\b/i.test(statement);
        if (!isTrigger || /\bEND\s*;\s*$/i.test(statement.trim())) {
          if (statement.replace(/--[^\n]*/g, "").trim()) statements.push(statement);
          start = index + 1;
        }
      }
    }
    const tail = sql.slice(start);
    if (tail.replace(/--[^\n]*/g, "").trim()) statements.push(tail);
    return statements;
  };
  const applySql = async sql => {
    for (const statement of splitSqlStatements(d1Sql(sql))) {
      await db.prepare(statement).run();
    }
  };
  await applySql(schema);
  await applySql(identityMigration);
  await applySql(feedMigration);
  await applySql(sessionRevocationMigration);
  await applySql(eventOutboxMigration);

  const publishRateLimitKey = await sha256("blogger:publish:" + blogId + "|" + userId);
  let allowHybridRelay = false;
  const env = {
    DB: db,
    APP_CRYPTO_SECRET: appCryptoSecret,
    APP_ORIGIN: "https://blueski.top",
    APP_BASE_PATH: "/",
    BLOGGER_CLIENT_ID: "controlled-integration-client",
    BLOGGER_CLIENT_SECRET: "controlled-integration-secret",
    GOOGLE_REDIRECT_URI: "https://api.blueski.top/auth/google/callback",
    SESSION_TTL_SECONDS: "3600",
    BLOGGER_PUBLISH_RELAY_ENABLED: "false",
    BLOGGER_PUBLISH_VPS_URL: "https://ingest.blueski.top/",
    BLOGGER_PUBLISH_ACCESS_CLIENT_ID: "controlled-access-client",
    BLOGGER_PUBLISH_ACCESS_CLIENT_SECRET: "controlled-access-secret",
    BLOGGER_PUBLISH_HMAC_KEY: "controlled-dual-route-publish-hmac-key-with-32-bytes",
    SERVICE_WEBHOOK_CONSUMERS: JSON.stringify({
      "data-centre": {
        endpoint: "https://data-centre.example.test/hooks",
        active_key_id: "test-v1",
        keys: { "test-v1": "controlled-service-event-test-key-with-at-least-32-bytes" },
      },
    }),
    BLOGGER_RATE_LIMITER: {
      async limit({ key }) {
        return { success: key !== publishRateLimitKey || allowHybridRelay };
      },
    },
  };
  const now = Math.floor(Date.now() / 1000);
  const session = await createStatelessAuthToken(env, {
    typ: "access",
    sub: userId,
    iat: now,
    exp: now + 600,
  });
  const payloadHash = await sha256(JSON.stringify({ blogId, title, content: body, labels, draft: false }));
  const receiptHash = await sha256(JSON.stringify({
    blogId,
    title,
    content: body,
    labels: [...labels].sort(),
    draft: false,
  }));
  const publishMarker = "tgpub_" + (await sha256(userId + "|" + operationKey)).slice(0, 32);
  const encryptedGrant = await encryptRefreshToken("controlled-google-refresh-token", env);

  await db.prepare("INSERT INTO users(id,google_sub,email,email_verified,display_name) VALUES(?,?,?,?,?)")
    .bind(userId, "google-sub-dual-route", "publisher@blueski.top", 1, "Dual Route Publisher").run();
  await db.prepare("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)")
    .bind(blogId, userId, "Member-owned integration blog", "https://owner.blogspot.com", "ADMIN").run();
  await db.prepare("INSERT INTO blogger_onboarding(user_id,status,google_sub,google_email,google_identity_verified_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)")
    .bind(userId, "connected", "google-sub-dual-route", "publisher@blueski.top").run();
  await db.prepare("INSERT INTO oauth_credentials(user_id,encrypted_refresh_token) VALUES(?,?)")
    .bind(userId, encryptedGrant).run();
  await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .bind(
      operationKey,
      userId,
      blogId,
      payloadHash,
      "failed",
      JSON.stringify({ route: "hybrid", failureStage: "relay_unavailable", receiptHash }),
      now,
      now,
    ).run();

  const context = {
    waitUntil(promise) { Promise.resolve(promise).catch(() => {}); },
    passThroughOnException() {},
  };
  const callWorker = async (path, payload, extraHeaders = {}) => worker.fetch(
    new Request("https://api.blueski.top" + path, {
      method: "POST",
      headers: {
        authorization: "Bearer " + session,
        origin: "https://blueski.top",
        "content-type": "application/json",
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
    }),
    env,
    context,
  );
  const row = async (key = operationKey) => db.prepare("SELECT status,response_json FROM publish_requests WHERE idempotency_key=?")
    .bind(key).first();
  const outboxCounts = async () => {
    const events = await db.prepare("SELECT COUNT(*) AS n FROM platform_service_events WHERE event_type='blogger.post.published'").first();
    const deliveries = await db.prepare("SELECT COUNT(*) AS n FROM platform_service_event_deliveries d JOIN platform_service_events e ON e.event_id=d.event_id WHERE e.event_type='blogger.post.published' AND d.consumer_id='data-centre'").first();
    return { events: Number(events?.n || 0), deliveries: Number(deliveries?.n || 0) };
  };

  // Scenario 1: a relay-capacity failure is eligible for Route 2, but a
  // Blogger-provider quota rejection is not. Both routes share provider quota.
  const providerQuotaKey = "dual-route-provider-quota-20270101";
  await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .bind(providerQuotaKey, userId, blogId, payloadHash, "failed",
      JSON.stringify({ route: "hybrid", failureStage: "provider", upstreamStatus: 429, receiptHash }),
      now, now).run();
  const quotaAdmission = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: providerQuotaKey });
  assert.equal(quotaAdmission.status, 409, "Blogger provider quota exhaustion must not be bypassed by Route 2");
  assert.equal((await quotaAdmission.json()).publishStatus, "failed");

  const admission = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: operationKey });
  assert.equal(admission.status, 200, await admission.text());
  const admittedState = await row();
  assert.equal(admittedState.status, "processing");
  assert.equal(JSON.parse(admittedState.response_json).failureStage, "direct_admission");

  const claims = await Promise.all([
    callWorker("/api/posts/direct-provider-claim", { blogId, idempotencyKey: operationKey }),
    callWorker("/api/posts/direct-provider-claim", { blogId, idempotencyKey: operationKey }),
  ]);
  const claimPayloads = await Promise.all(claims.map(response => response.json()));
  assert.equal(claimPayloads.filter(value => value.claimed === true).length, 1);
  assert.equal(claimPayloads.filter(value => value.claimed === false).length, 1);
  assert.equal(claims.filter(response => response.status === 200).length, 1);
  const winningClaim = claimPayloads.find(value => value.claimed === true);
  assert.match(winningClaim.providerAttemptId, /^[A-Za-z0-9_-]{32,64}$/);

  // Scenario 2: model a connection loss after Blogger may have accepted the
  // insert. The durable provider-started claim prevents any second insert;
  // recovery must reconcile the same key against Blogger's existing post.
  const replayAdmission = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: operationKey });
  const replayAdmissionBody = await replayAdmission.json();
  assert.equal(replayAdmission.status, 200);
  assert.equal(replayAdmissionBody.providerStarted, true);
  assert.equal(replayAdmissionBody.providerAttemptId, winningClaim.providerAttemptId,
    "resume must preserve the exact fenced provider attempt for failure receipts");
  const replayClaim = await callWorker("/api/posts/direct-provider-claim", { blogId, idempotencyKey: operationKey });
  assert.equal(replayClaim.status, 409);
  const replayClaimBody = await replayClaim.json();
  assert.equal(replayClaimBody.claimed, false);
  assert.equal(replayClaimBody.providerAttemptId, winningClaim.providerAttemptId,
    "a repeated provider claim must expose the same fenced attempt, never mint a new one");

  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const providerCalls = [];
  let relayResponse = new Response(JSON.stringify({
    error: "Controlled relay capacity exhausted",
    failureStage: "relay",
  }), { status: 503, headers: { "content-type": "application/json" } });
  const providerPost = {
    id: postId,
    blog: { id: blogId },
    title,
    content: body,
    url: "https://owner.blogspot.com/2027/01/dual-route-integration.html",
    published: "2027-01-01T19:00:00.000Z",
    updated: "2027-01-01T19:00:00.000Z",
    status: "LIVE",
    customMetaData: JSON.stringify({ blueskiPublishKey: operationKey, blueskiPublisher: "blueski-fusion-v1" }),
    labels: [publishMarker, ...labels],
  };
  const providerPosts = new Map([[postId, providerPost]]);
  let providerReadBarrier = null;
  const createBarrier = expected => {
    let arrivals = 0;
    let release;
    const promise = new Promise(resolve => { release = resolve; });
    return {
      async arrive() {
        arrivals++;
        if (arrivals === expected) release();
        await promise;
      },
    };
  };
  globalThis.caches = {
    default: {
      async delete() { return true; },
      async match() { return undefined; },
      async put() {},
    },
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    providerCalls.push({ url: url.href, method: init.method || "GET" });
    if (url.hostname === "oauth2.googleapis.com" && url.pathname === "/token") {
      return new Response(JSON.stringify({ access_token: "controlled-blogger-access-token", expires_in: 3600 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.hostname === "ingest.blueski.top" && url.pathname === "/v1/publish") {
      return relayResponse.clone();
    }
    const matchedPostId = [...providerPosts.keys()].find(id => url.pathname.endsWith("/posts/" + id));
    if (url.hostname === "www.googleapis.com" && matchedPostId) {
      if (providerReadBarrier) await providerReadBarrier.arrive();
      return new Response(JSON.stringify(providerPosts.get(matchedPostId)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "Unexpected controlled-provider request" }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    // Scenario 1: exercise the actual hybrid Worker route. A relay-side
    // capacity rejection is a definitive pre-provider failure and can hand
    // the same key to Route 2. A Blogger-provider 429 cannot.
    env.BLOGGER_PUBLISH_RELAY_ENABLED = "true";
    allowHybridRelay = true;
    const relayCapacityKey = "dual-route-relay-capacity-20270101";
    const relayCapacity = await callWorker("/api/posts", {
      blogId, title, content: body, labels, draft: false,
    }, { "Idempotency-Key": relayCapacityKey });
    const relayCapacityBody = await relayCapacity.json();
    assert.equal(relayCapacity.status, 503, JSON.stringify(relayCapacityBody));
    assert.equal(relayCapacityBody.failureStage, "relay_unavailable");
    const relayCapacityState = await row(relayCapacityKey);
    assert.equal(relayCapacityState.status, "failed");
    assert.equal(JSON.parse(relayCapacityState.response_json).failureStage, "relay_unavailable");
    const relayHandoff = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: relayCapacityKey });
    assert.equal(relayHandoff.status, 200, await relayHandoff.text());

    const liveProviderQuotaKey = "dual-route-provider-quota-live-20270101";
    relayResponse = new Response(JSON.stringify({
      error: "Controlled Blogger provider quota exhaustion",
      failureStage: "provider",
    }), { status: 429, headers: { "content-type": "application/json" } });
    const providerQuota = await callWorker("/api/posts", {
      blogId, title, content: body, labels, draft: false,
    }, { "Idempotency-Key": liveProviderQuotaKey });
    const providerQuotaBody = await providerQuota.json();
    assert.equal(providerQuota.status, 429, JSON.stringify(providerQuotaBody));
    assert.equal(providerQuotaBody.failureStage, "provider");
    const providerQuotaHandoff = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: liveProviderQuotaKey });
    assert.equal(providerQuotaHandoff.status, 409, "shared Blogger quota must not be bypassed by direct publishing");
    // Keep the later route race at the deterministic pre-provider admission
    // boundary; the quota response above must never be reused as relay evidence.
    allowHybridRelay = false;

    // A hybrid retry after direct admission must stop at Main's D1 claim and
    // must not contact the VPS or Blogger provider.
    const providerCallsBeforeHybridRetry = providerCalls.length;
    const hybridRetry = await callWorker("/api/posts", {
      blogId,
      title,
      content: body,
      labels,
      draft: false,
    }, { "Idempotency-Key": operationKey });
    const hybridRetryPayload = await hybridRetry.json();
    assert.equal(hybridRetry.status, 409, JSON.stringify(hybridRetryPayload));
    assert.equal(hybridRetryPayload.route, "direct");
    assert.equal(hybridRetryPayload.failureStage, "direct_provider_started");
    assert.equal(providerCalls.length, providerCallsBeforeHybridRetry, "hybrid retry must not add provider or relay calls");

    // Race a fresh direct admission against a hybrid retry from the same
    // failed hybrid state. Exactly one route can win the D1 compare-and-swap.
    const raceKey = "dual-route-handoff-race-20270101";
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(
        raceKey,
        userId,
        blogId,
        payloadHash,
        "failed",
        JSON.stringify({ route: "hybrid", failureStage: "relay_unavailable", receiptHash }),
        now,
        now,
      ).run();
    const [raceAdmission, raceHybrid] = await Promise.all([
      callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: raceKey }),
      callWorker("/api/posts", { blogId, title, content: body, labels, draft: false }, { "Idempotency-Key": raceKey }),
    ]);
    const raceAdmissionBody = await raceAdmission.json();
    const raceHybridBody = await raceHybrid.json();
    if (raceAdmission.status === 200) {
      assert.equal(raceHybrid.status, 409, JSON.stringify(raceHybridBody));
      assert.equal(raceHybridBody.route, "direct");
    } else {
      assert.equal(raceAdmission.status, 409, JSON.stringify(raceAdmissionBody));
      assert.equal(raceHybrid.status, 429, JSON.stringify(raceHybridBody));
      assert.equal(raceHybridBody.failureStage, "hybrid_admission");
      const recoveredAdmission = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: raceKey });
      assert.equal(recoveredAdmission.status, 200, await recoveredAdmission.text());
    }
    const raceState = await db.prepare("SELECT status,response_json FROM publish_requests WHERE idempotency_key=?")
      .bind(raceKey).first();
    assert.equal(raceState.status, "processing");
    assert.equal(JSON.parse(raceState.response_json).route, "direct");
    assert.equal(JSON.parse(raceState.response_json).failureStage, "direct_admission");

    const revisionBefore = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    // Scenario 3 + 4: hold both provider reads at a deterministic barrier so
    // the two direct receipts and a hybrid retry overlap on the same D1 key.
    providerReadBarrier = createBarrier(2);
    const [hybridReconcileRace, ...receipts] = await Promise.all([
      callWorker("/api/posts", { blogId, title, content: body, labels, draft: false }, { "Idempotency-Key": operationKey }),
      callWorker("/api/posts/direct-reconcile", { blogId, postId, idempotencyKey: operationKey }),
      callWorker("/api/posts/direct-reconcile", { blogId, postId, idempotencyKey: operationKey }),
    ]);
    providerReadBarrier = null;
    const hybridRaceBody = await hybridReconcileRace.json();
    assert.ok([200, 409].includes(hybridReconcileRace.status), JSON.stringify(hybridRaceBody));
    if (hybridReconcileRace.status === 409) {
      assert.equal(hybridRaceBody.route, "direct");
    } else {
      assert.equal(hybridRaceBody.id, postId);
      assert.equal(hybridRaceBody.route, "direct");
    }
    const receiptBodies = await Promise.all(receipts.map(response => response.json()));
    assert.ok(receipts.every(response => response.status === 200), JSON.stringify(receiptBodies));
    assert.ok(receiptBodies.every(receipt => receipt.id === postId && receipt.route === "direct"));

    const committed = await row();
    assert.equal(committed.status, "succeeded");
    assert.equal(JSON.parse(committed.response_json).id, postId);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_post_owners WHERE post_key=?").bind(providerPost.url).first().then(x => x.n), 1);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_public_posts WHERE post_key=?").bind(providerPost.url).first().then(x => x.n), 1);
    const revisionAfter = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    assert.equal(revisionAfter.revision, revisionBefore.revision + 1);
    const outboxAfterFirstCommit = await outboxCounts();
    assert.deepEqual(outboxAfterFirstCommit, { events: 1, deliveries: 1 }, "concurrent direct reconciliation must atomically emit exactly one Data Centre event");
    const firstEvent = await db.prepare("SELECT canonical_payload FROM platform_service_events WHERE event_type='blogger.post.published'").first();
    assert.ok(firstEvent?.canonical_payload);
    assert.doesNotMatch(firstEvent.canonical_payload, /title|content|access_token|refresh_token|email/i, "service events must remain metadata-only");
    assert.equal(providerCalls.filter(call => call.url.includes("/token")).length, 1);
    assert.equal(providerCalls.filter(call => call.url.includes("/posts/" + postId)).length, 2);

    // Scenario 5: replay Main's durable receipt after a client/relay restart.
    // This exercises the Main/D1 half of recovery; the VPS Go tests separately
    // exercise persistent relay state across process restarts and instances.
    // Main returns the original receipt and rejects a different post ID.
    const readsBeforeReplay = providerCalls.length;
    const outboxBeforeReplay = await outboxCounts();
    const replayReceipt = await callWorker("/api/posts/direct-reconcile", { blogId, postId, idempotencyKey: operationKey });
    assert.equal(replayReceipt.status, 200);
    assert.equal((await replayReceipt.json()).id, postId);
    const conflictingDuplicate = await callWorker("/api/posts/direct-reconcile", {
      blogId, postId: "987654321098767", idempotencyKey: operationKey,
    });
    assert.equal(conflictingDuplicate.status, 409);
    assert.equal(providerCalls.length, readsBeforeReplay, "committed replay must not contact Blogger again");
    assert.deepEqual(await outboxCounts(), outboxBeforeReplay, "committed replay must not emit a second service event");

    // Scenario 6: Blogger has accepted a direct post, but Main's atomic D1
    // receipt batch fails. Keep the operation processing/ambiguous, then prove
    // a later reconciliation can commit exactly once with the same key.
    const commitFailKey = "dual-route-d1-commit-failure-20270101";
    const commitFailPostId = "987654321098766";
    const commitFailMarker = "tgpub_" + (await sha256(userId + "|" + commitFailKey)).slice(0, 32);
    const commitFailUrl = "https://owner.blogspot.com/2027/01/d1-commit-recovery.html";
    providerPosts.set(commitFailPostId, {
      id: commitFailPostId,
      blog: { id: blogId },
      title,
      content: body,
      url: commitFailUrl,
      published: "2027-01-01T19:05:00.000Z",
      updated: "2027-01-01T19:05:00.000Z",
      status: "LIVE",
      customMetaData: JSON.stringify({ blueskiPublishKey: commitFailKey, blueskiPublisher: "blueski-fusion-v1" }),
      labels: [commitFailMarker, ...labels],
    });
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(commitFailKey, userId, blogId, payloadHash, "failed",
        JSON.stringify({ route: "hybrid", failureStage: "relay_unavailable", receiptHash }),
        now, now).run();
    const commitAdmission = await callWorker("/api/posts/direct-admit", { blogId, idempotencyKey: commitFailKey });
    assert.equal(commitAdmission.status, 200, await commitAdmission.text());
    const commitClaim = await callWorker("/api/posts/direct-provider-claim", { blogId, idempotencyKey: commitFailKey });
    assert.equal(commitClaim.status, 200, await commitClaim.text());

    const originalDb = env.DB;
    let failNextBatch = true;
    env.DB = new Proxy(db, {
      get(target, property) {
        if (property === "batch") return async statements => {
          if (failNextBatch) {
            failNextBatch = false;
            throw new Error("Injected D1 receipt batch failure");
          }
          return target.batch(statements);
        };
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const outboxBeforeFailedCommit = await outboxCounts();
    const failedCommit = await callWorker("/api/posts/direct-reconcile", {
      blogId, postId: commitFailPostId, idempotencyKey: commitFailKey,
    });
    assert.equal(failedCommit.status, 503, await failedCommit.text());
    const pendingAfterCommitFailure = await row(commitFailKey);
    assert.equal(pendingAfterCommitFailure.status, "processing");
    assert.equal(JSON.parse(pendingAfterCommitFailure.response_json).failureStage, "direct_provider_started");
    assert.deepEqual(await outboxCounts(), outboxBeforeFailedCommit, "failed D1 batch must not leak a service event");
    env.DB = originalDb;

    const recoveredCommit = await callWorker("/api/posts/direct-reconcile", {
      blogId, postId: commitFailPostId, idempotencyKey: commitFailKey,
    });
    assert.equal(recoveredCommit.status, 200, await recoveredCommit.text());
    assert.equal((await row(commitFailKey)).status, "succeeded");
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_post_owners WHERE post_key=?")
      .bind(commitFailUrl).first().then(x => x.n), 1);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_public_posts WHERE post_key=?")
      .bind(commitFailUrl).first().then(x => x.n), 1);
    assert.deepEqual(await outboxCounts(), { events: outboxBeforeFailedCommit.events + 1, deliveries: outboxBeforeFailedCommit.deliveries + 1 }, "recovered direct reconciliation must emit exactly one event");
    // Scenario 7: Blogger definitively rejects the direct insert with 429,
    // but the client loses Main's acknowledgement. Replaying the exact failure
    // receipt must be idempotent and must leave the same operation eligible for
    // a later direct retry without creating a second publication identity.
    const providerReceiptKey = "dual-route-provider-receipt-replay-20270101";
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(
        providerReceiptKey,
        userId,
        blogId,
        payloadHash,
        "failed",
        JSON.stringify({ route: "hybrid", failureStage: "relay_unavailable", receiptHash }),
        now,
        now,
      ).run();
    const receiptAdmission = await callWorker("/api/posts/direct-admit", {
      blogId, idempotencyKey: providerReceiptKey,
    });
    assert.equal(receiptAdmission.status, 200);
    const receiptClaim = await callWorker("/api/posts/direct-provider-claim", {
      blogId, idempotencyKey: providerReceiptKey,
    });
    assert.equal(receiptClaim.status, 200);
    const receiptClaimBody = await receiptClaim.json();
    assert.equal(receiptClaimBody.claimed, true);
    assert.match(receiptClaimBody.providerAttemptId, /^[A-Za-z0-9_-]{32,64}$/);

    const providerFailurePayload = {
      blogId,
      idempotencyKey: providerReceiptKey,
      providerAttemptId: receiptClaimBody.providerAttemptId,
      providerStatus: 429,
      providerErrorCode: "provider_rejected",
    };
    const firstFailureReceipt = await callWorker(
      "/api/posts/direct-provider-failure",
      providerFailurePayload,
    );
    assert.equal(firstFailureReceipt.status, 200);
    assert.equal((await firstFailureReceipt.json()).recorded, true);

    // Simulate the mobile client retrying because the first 200 response was
    // lost. Main must recognize the already-committed exact rejection.
    const replayedFailureReceipt = await callWorker(
      "/api/posts/direct-provider-failure",
      providerFailurePayload,
    );
    const replayedFailureBody = await replayedFailureReceipt.json();
    assert.equal(replayedFailureReceipt.status, 200, JSON.stringify(replayedFailureBody));
    assert.equal(replayedFailureBody.recorded, true);
    assert.equal(replayedFailureBody.upstreamStatus, 429);

    const failedProviderState = await row(providerReceiptKey);
    assert.equal(failedProviderState.status, "failed");
    assert.equal(JSON.parse(failedProviderState.response_json).failureStage, "provider");
    assert.equal(JSON.parse(failedProviderState.response_json).upstreamStatus, 429);

    // A later retry uses the same key and the same receipt hash. The shared
    // Blogger quota is not bypassed: this only reopens admission after the
    // provider has definitively rejected the previous attempt.
    const retryAdmission = await callWorker("/api/posts/direct-admit", {
      blogId, idempotencyKey: providerReceiptKey,
    });
    assert.equal(retryAdmission.status, 200);
    const retryClaim = await callWorker("/api/posts/direct-provider-claim", {
      blogId, idempotencyKey: providerReceiptKey,
    });
    assert.equal(retryClaim.status, 200);
    const retryClaimBody = await retryClaim.json();
    assert.notEqual(retryClaimBody.providerAttemptId, receiptClaimBody.providerAttemptId);

    // Simulate a cold Worker isolate after process termination: re-import the
    // exact bundled Worker module while retaining only the durable D1 ledger.
    // A delayed rejection from the old provider attempt must remain fenced by
    // its attempt ID even when no in-memory state survives the restart.
    const restartedModule = await import(
      "data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64") + "#cold-isolate-after-restart"
    );
    const restartedWorker = restartedModule.default;
    const staleReceiptAfterRestart = await restartedWorker.fetch(
      new Request("https://api.blueski.top/api/posts/direct-provider-failure", {
        method: "POST",
        headers: {
          authorization: "Bearer " + session,
          origin: "https://blueski.top",
          "content-type": "application/json",
        },
        body: JSON.stringify(providerFailurePayload),
      }),
      env,
      context,
    );
    assert.equal(staleReceiptAfterRestart.status, 409);
    assert.equal((await staleReceiptAfterRestart.json()).code, "PROVIDER_ATTEMPT_MISMATCH");
    const stateAfterRestartedStaleReceipt = await row(providerReceiptKey);
    assert.equal(stateAfterRestartedStaleReceipt.status, "processing");
    assert.equal(JSON.parse(stateAfterRestartedStaleReceipt.response_json).providerAttemptId, retryClaimBody.providerAttemptId);

    // A delayed 429 receipt from the previous attempt must not be allowed to
    // poison the new provider claim under the same publication identity.
    const staleFailureReceipt = await callWorker(
      "/api/posts/direct-provider-failure",
      providerFailurePayload,
    );
    assert.equal(staleFailureReceipt.status, 409);
    const staleFailureBody = await staleFailureReceipt.json();
    assert.equal(staleFailureBody.code, "PROVIDER_ATTEMPT_MISMATCH");
    const retriedProviderState = await row(providerReceiptKey);
    assert.equal(retriedProviderState.status, "processing");
    assert.equal(JSON.parse(retriedProviderState.response_json).failureStage, "direct_provider_started");
    assert.equal(JSON.parse(retriedProviderState.response_json).providerAttemptId, retryClaimBody.providerAttemptId);
    const newerAttemptFailure = await callWorker("/api/posts/direct-provider-failure",{
      blogId,idempotencyKey:providerReceiptKey,providerAttemptId:retryClaimBody.providerAttemptId,
      providerStatus:429,providerErrorCode:"provider_rejected",
    });
    assert.equal(newerAttemptFailure.status,200);
    const staleReplayAfterNewerFailure = await callWorker(
      "/api/posts/direct-provider-failure",providerFailurePayload,
    );
    assert.equal(staleReplayAfterNewerFailure.status,409);
    assert.equal((await staleReplayAfterNewerFailure.json()).code,"PROVIDER_ATTEMPT_MISMATCH");
    const newerFailureState = await row(providerReceiptKey);
    assert.equal(newerFailureState.status,"failed");
    assert.equal(JSON.parse(newerFailureState.response_json).providerAttemptId,retryClaimBody.providerAttemptId);

    // Scenario 8: hold successful Blogger verification while the definitive
    // provider-failure receipt wins the D1 compare-and-swap. The losing
    // reconciliation must leave all canonical feed tables untouched.
    const arbitrationKey = "dual-route-receipt-reconcile-race-20270101";
    const arbitrationPostId = "987654321098768";
    const arbitrationUrl = "https://owner.blogspot.com/2027/01/receipt-reconcile-race.html";
    const arbitrationMarker = "tgpub_" + (await sha256(userId + "|" + arbitrationKey)).slice(0, 32);
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(arbitrationKey,userId,blogId,payloadHash,"failed",
        JSON.stringify({route:"hybrid",failureStage:"relay_unavailable",receiptHash}),now,now).run();
    const arbitrationAdmission = await callWorker("/api/posts/direct-admit",{blogId,idempotencyKey:arbitrationKey});
    assert.equal(arbitrationAdmission.status,200);
    const arbitrationClaim = await callWorker("/api/posts/direct-provider-claim",{blogId,idempotencyKey:arbitrationKey});
    assert.equal(arbitrationClaim.status,200);
    const arbitrationClaimBody = await arbitrationClaim.json();
    providerPosts.set(arbitrationPostId,{
      id:arbitrationPostId,blog:{id:blogId},title,content:body,
      url:arbitrationUrl,published:"2027-01-01T19:10:00.000Z",updated:"2027-01-01T19:10:00.000Z",
      status:"LIVE",customMetaData:JSON.stringify({blueskiPublishKey:arbitrationKey,blueskiPublisher:"blueski-direct-v1"}),
      labels:[arbitrationMarker,...labels],
    });
    const revisionBeforeArbitration = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    const outboxBeforeArbitration = await outboxCounts();
    let releaseArbitrationRead;
    let markArbitrationRead;
    const arbitrationReadStarted = new Promise(resolve=>{markArbitrationRead=resolve;});
    providerReadBarrier = {
      async arrive(){
        markArbitrationRead();
        await new Promise(resolve=>{releaseArbitrationRead=resolve;});
      },
    };
    const losingReconcilePromise = callWorker("/api/posts/direct-reconcile",{
      blogId,postId:arbitrationPostId,idempotencyKey:arbitrationKey,
    });
    await arbitrationReadStarted;
    const winningFailureReceipt = await callWorker("/api/posts/direct-provider-failure",{
      blogId,idempotencyKey:arbitrationKey,providerAttemptId:arbitrationClaimBody.providerAttemptId,
      providerStatus:429,providerErrorCode:"provider_rejected",
    });
    assert.equal(winningFailureReceipt.status,200,await winningFailureReceipt.text());
    releaseArbitrationRead();
    const losingReconcile = await losingReconcilePromise;
    providerReadBarrier = null;
    assert.equal(losingReconcile.status,503,await losingReconcile.text());
    const arbitrationState = await row(arbitrationKey);
    assert.equal(arbitrationState.status,"failed");
    assert.equal(JSON.parse(arbitrationState.response_json).failureStage,"provider");
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_post_owners WHERE post_key=?").bind(arbitrationUrl).first().then(x=>x.n),0);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_public_posts WHERE post_key=?").bind(arbitrationUrl).first().then(x=>x.n),0);
    const revisionAfterArbitration = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    assert.equal(revisionAfterArbitration.revision,revisionBeforeArbitration.revision);
    assert.deepEqual(await outboxCounts(), outboxBeforeArbitration, "losing reconciliation must not emit an event");

    // A receipt arriving after successful canonical reconciliation cannot
    // retroactively turn the completed publication into a failed attempt.
    const successKey = "dual-route-reconcile-wins-receipt-race-20270101";
    const successPostId = "987654321098769";
    const successUrl = "https://owner.blogspot.com/2027/01/reconcile-wins.html";
    const successMarker = "tgpub_" + (await sha256(userId + "|" + successKey)).slice(0, 32);
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(successKey,userId,blogId,payloadHash,"failed",
        JSON.stringify({route:"hybrid",failureStage:"relay_unavailable",receiptHash}),now,now).run();
    assert.equal((await callWorker("/api/posts/direct-admit",{blogId,idempotencyKey:successKey})).status,200);
    const successClaim = await callWorker("/api/posts/direct-provider-claim",{blogId,idempotencyKey:successKey});
    assert.equal(successClaim.status,200);
    const successClaimBody = await successClaim.json();
    providerPosts.set(successPostId,{
      id:successPostId,blog:{id:blogId},title,content:body,
      url:successUrl,published:"2027-01-01T19:15:00.000Z",updated:"2027-01-01T19:15:00.000Z",
      status:"LIVE",customMetaData:JSON.stringify({blueskiPublishKey:successKey,blueskiPublisher:"blueski-direct-v1"}),
      labels:[successMarker,...labels],
    });
    const outboxBeforeSuccessRace = await outboxCounts();
    const successReconcile = await callWorker("/api/posts/direct-reconcile",{blogId,postId:successPostId,idempotencyKey:successKey});
    assert.equal(successReconcile.status,200,await successReconcile.text());
    assert.deepEqual(await outboxCounts(), { events: outboxBeforeSuccessRace.events + 1, deliveries: outboxBeforeSuccessRace.deliveries + 1 }, "successful reconciliation must create one event and one delivery");
    const losingLateFailure = await callWorker("/api/posts/direct-provider-failure",{
      blogId,idempotencyKey:successKey,providerAttemptId:successClaimBody.providerAttemptId,
      providerStatus:429,providerErrorCode:"provider_rejected",
    });
    assert.equal(losingLateFailure.status,409);
    const losingLateFailureBody = await losingLateFailure.json();
    assert.equal(losingLateFailureBody.code,"PUBLICATION_ALREADY_SUCCEEDED");
    const successState = await row(successKey);
    assert.equal(successState.status,"succeeded");
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_post_owners WHERE post_key=?").bind(successUrl).first().then(x=>x.n),1);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_public_posts WHERE post_key=?").bind(successUrl).first().then(x=>x.n),1);

    // Scenario 10: overlap a definitive failure receipt with successful
    // reconciliation, but pause the failure's conditional UPDATE after its
    // initial read. Reconciliation commits first; the delayed stale UPDATE
    // must then lose its compare-and-swap without changing the canonical feed.
    const successRaceKey = "dual-route-reconcile-wins-overlapping-failure-20270102";
    const successRaceBlogId = "123456789012346";
    const successRacePayloadHash = await sha256(JSON.stringify({blogId:successRaceBlogId,title,content:body,labels,draft:false}));
    const successRacePostId = "987654321098770";
    const successRaceUrl = "https://owner.blogspot.com/2027/01/reconcile-wins-overlapping-failure.html";
    const successRaceMarker = "tgpub_" + (await sha256(userId + "|" + successRaceKey)).slice(0, 32);
    // Use a dedicated member-owned blog identity so this additional race
    // scenario does not consume the primary blog's deliberately bounded
    // direct-admission rate-limit budget.
    await db.prepare("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)")
      .bind(successRaceBlogId,userId,"Member-owned race integration blog","https://race-owner.blogspot.com","ADMIN").run();
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(successRaceKey,userId,successRaceBlogId,successRacePayloadHash,"failed",
        JSON.stringify({route:"hybrid",failureStage:"relay_unavailable",receiptHash:successRacePayloadHash}),now,now).run();
    assert.equal((await callWorker("/api/posts/direct-admit",{blogId:successRaceBlogId,idempotencyKey:successRaceKey})).status,200);
    const successRaceClaim = await callWorker("/api/posts/direct-provider-claim",{blogId:successRaceBlogId,idempotencyKey:successRaceKey});
    assert.equal(successRaceClaim.status,200);
    const successRaceClaimBody = await successRaceClaim.json();
    providerPosts.set(successRacePostId,{
      id:successRacePostId,blog:{id:successRaceBlogId},title,content:body,
      url:successRaceUrl,published:"2027-01-01T19:20:00.000Z",updated:"2027-01-01T19:20:00.000Z",
      status:"LIVE",customMetaData:JSON.stringify({blueskiPublishKey:successRaceKey,blueskiPublisher:"blueski-direct-v1"}),
      labels:[successRaceMarker,...labels],
    });
    const successRaceRevisionBefore = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    const successRaceOutboxBefore = await outboxCounts();
    const originalSuccessRaceDb = env.DB;
    let releaseDelayedFailureUpdate;
    let markDelayedFailureUpdateReached;
    const delayedFailureUpdateGate = new Promise(resolve=>{releaseDelayedFailureUpdate=resolve;});
    const delayedFailureUpdateReached = new Promise(resolve=>{markDelayedFailureUpdateReached=resolve;});
    let delayedFailureUpdateReleased = false;
    try {
      env.DB = new Proxy(originalSuccessRaceDb,{
        get(target,property){
          if(property==="prepare")return sql=>{
            const statement=target.prepare(sql);
            if(!String(sql).trimStart().startsWith("UPDATE publish_requests SET status='failed'"))return statement;
            return {
              bind(...values){
                const bound=statement.bind(...values);
                return {
                  async run(){
                    markDelayedFailureUpdateReached();
                    await delayedFailureUpdateGate;
                    return bound.run();
                  },
                };
              },
            };
          };
          const value=Reflect.get(target,property,target);
          return typeof value==="function"?value.bind(target):value;
        },
      });
      const delayedFailureReceipt = callWorker("/api/posts/direct-provider-failure",{
        blogId:successRaceBlogId,idempotencyKey:successRaceKey,providerAttemptId:successRaceClaimBody.providerAttemptId,
        providerStatus:429,providerErrorCode:"provider_rejected",
      });
      await delayedFailureUpdateReached;
      const winningSuccessReconcile = await callWorker("/api/posts/direct-reconcile",{
        blogId:successRaceBlogId,postId:successRacePostId,idempotencyKey:successRaceKey,
      });
      assert.equal(winningSuccessReconcile.status,200,await winningSuccessReconcile.text());
      releaseDelayedFailureUpdate();
      delayedFailureUpdateReleased = true;
      const losingFailureReceipt = await delayedFailureReceipt;
      assert.equal(losingFailureReceipt.status,409,await losingFailureReceipt.text());
    } finally {
      if(!delayedFailureUpdateReleased)releaseDelayedFailureUpdate();
      env.DB = originalSuccessRaceDb;
    }
    const successRaceState = await row(successRaceKey);
    assert.equal(successRaceState.status,"succeeded");
    assert.equal(JSON.parse(successRaceState.response_json).id,successRacePostId);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_post_owners WHERE post_key=?").bind(successRaceUrl).first().then(x=>x.n),1);
    assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM blogger_public_posts WHERE post_key=?").bind(successRaceUrl).first().then(x=>x.n),1);
    const successRaceRevisionAfter = await db.prepare("SELECT revision FROM blogger_public_feed_revision WHERE id=1").first();
    assert.equal(successRaceRevisionAfter.revision,successRaceRevisionBefore.revision+1);
    assert.deepEqual(await outboxCounts(),{
      events:successRaceOutboxBefore.events+1,
      deliveries:successRaceOutboxBefore.deliveries+1,
    },"successful reconciliation must win the overlapping stale failure receipt and emit one canonical event");

    // Scenario 11: both direct-route admission requests read the same
    // pre-admission failure before either conditional D1 transition is allowed
    // to proceed. Exactly one CAS wins; the loser observes the same accepted
    // direct admission rather than creating a second operation identity.
    const admissionRaceKey = "dual-route-simultaneous-direct-admission-20270102";
    const admissionRaceBlogId = "123456789012347";
    const admissionRacePayloadHash = await sha256(JSON.stringify({
      blogId:admissionRaceBlogId,title,content:body,labels,draft:false,
    }));
    await db.prepare("INSERT INTO connected_blogs(blog_id,user_id,name,url,role) VALUES(?,?,?,?,?)")
      .bind(admissionRaceBlogId,userId,"Member-owned admission race blog","https://admission-owner.blogspot.com","ADMIN").run();
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(admissionRaceKey,userId,admissionRaceBlogId,admissionRacePayloadHash,"failed",
        JSON.stringify({route:"hybrid",failureStage:"relay_unavailable",receiptHash:admissionRacePayloadHash}),now,now).run();
    const originalAdmissionRaceDb = env.DB;
    let admissionRaceArrivals = 0;
    let releaseAdmissionRaceReads;
    const admissionRaceReadGate = new Promise(resolve=>{releaseAdmissionRaceReads=resolve;});
    env.DB = new Proxy(originalAdmissionRaceDb,{
      get(target,property){
        if(property==="prepare")return sql=>{
          const statement=target.prepare(sql);
          if(!String(sql).includes("SELECT owner_id,blog_id,status,response_json FROM publish_requests WHERE idempotency_key=?"))return statement;
          return {
            bind(...values){
              const bound=statement.bind(...values);
              return {
                async first(...args){
                  const result=await bound.first(...args);
                  if(values[0]===admissionRaceKey&&admissionRaceArrivals<2){
                    admissionRaceArrivals++;
                    if(admissionRaceArrivals===2)releaseAdmissionRaceReads();
                    await admissionRaceReadGate;
                  }
                  return result;
                },
              };
            },
          };
        };
        const value=Reflect.get(target,property,target);
        return typeof value==="function"?value.bind(target):value;
      },
    });
    let admissionRaceResults;
    try {
      admissionRaceResults=await Promise.all([
        callWorker("/api/posts/direct-admit",{blogId:admissionRaceBlogId,idempotencyKey:admissionRaceKey}),
        callWorker("/api/posts/direct-admit",{blogId:admissionRaceBlogId,idempotencyKey:admissionRaceKey}),
      ]);
    } finally {
      env.DB=originalAdmissionRaceDb;
    }
    assert.equal(admissionRaceArrivals,2,"both admission requests must observe the pre-transition row");
    assert.deepEqual(admissionRaceResults.map(response=>response.status),[200,200]);
    const admissionRaceBodies=await Promise.all(admissionRaceResults.map(response=>response.json()));
    assert.ok(admissionRaceBodies.every(value=>value.accepted===true&&value.route==="direct"));
    assert.equal(new Set(admissionRaceBodies.map(value=>value.publishMarker)).size,1,"both requests must resolve to one canonical publish marker");
    const admissionRaceState=await row(admissionRaceKey);
    assert.equal(admissionRaceState.status,"processing");
    const admissionRaceEvidence=JSON.parse(admissionRaceState.response_json);
    assert.equal(admissionRaceEvidence.route,"direct");
    assert.equal(admissionRaceEvidence.failureStage,"direct_admission");
    assert.equal(admissionRaceEvidence.receiptHash,admissionRacePayloadHash);

    // Scenario 9: direct provider claim and a hybrid retry overlap on the same
    // already-admitted publication. The hybrid route must not reach the relay
    // or provider regardless of which request observes the D1 state first.
    const claimRaceKey = "dual-route-claim-hybrid-retry-race-20270101";
    await db.prepare("INSERT INTO publish_requests(idempotency_key,owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(claimRaceKey,userId,blogId,payloadHash,"failed",
        JSON.stringify({route:"hybrid",failureStage:"relay_unavailable",receiptHash}),now,now).run();
    assert.equal((await callWorker("/api/posts/direct-admit",{blogId,idempotencyKey:claimRaceKey})).status,200);
    const providerCallsBeforeClaimRace = providerCalls.length;
    const originalClaimRaceDb = env.DB;
    let claimRaceReadArrivals = 0;
    let releaseClaimRaceReads;
    const claimRaceReadGate = new Promise(resolve=>{releaseClaimRaceReads=resolve;});
    env.DB = new Proxy(originalClaimRaceDb,{
      get(target,property){
        if(property==="prepare")return sql=>{
          const statement=target.prepare(sql);
          const query=String(sql);
          const isClaimRead=query.includes("SELECT owner_id,blog_id,status,response_json FROM publish_requests WHERE idempotency_key=?");
          const isHybridRead=query.includes("SELECT owner_id,blog_id,payload_hash,status,response_json,created_at,updated_at FROM publish_requests WHERE idempotency_key=?");
          if(!isClaimRead&&!isHybridRead)return statement;
          return {
            bind(...values){
              const bound=statement.bind(...values);
              return {
                async first(...args){
                  const result=await bound.first(...args);
                  if(values[0]===claimRaceKey&&claimRaceReadArrivals<2){
                    claimRaceReadArrivals++;
                    if(claimRaceReadArrivals===2)releaseClaimRaceReads();
                    await claimRaceReadGate;
                  }
                  return result;
                },
              };
            },
          };
        };
        const value=Reflect.get(target,property,target);
        return typeof value==="function"?value.bind(target):value;
      },
    });
    let claimRaceClaim,claimRaceHybrid;
    try {
      [claimRaceClaim,claimRaceHybrid] = await Promise.all([
        callWorker("/api/posts/direct-provider-claim",{blogId,idempotencyKey:claimRaceKey}),
        callWorker("/api/posts",{blogId,title,content:body,labels,draft:false},{"Idempotency-Key":claimRaceKey}),
      ]);
    } finally {
      env.DB=originalClaimRaceDb;
    }
    assert.equal(claimRaceReadArrivals,2,"direct claim and hybrid retry must both observe the same pre-claim D1 state");
    const claimRaceClaimBody = await claimRaceClaim.json();
    assert.equal(claimRaceClaim.status,200,JSON.stringify(claimRaceClaimBody));
    assert.equal(claimRaceClaimBody.claimed,true);
    const claimRaceHybridBody = await claimRaceHybrid.json();
    assert.equal(claimRaceHybrid.status,409,JSON.stringify(claimRaceHybridBody));
    assert.equal(claimRaceHybridBody.route,"direct");
    assert.equal(providerCalls.length,providerCallsBeforeClaimRace,"hybrid retry must not call relay or Blogger after direct provider claim");
    const claimRaceState = await row(claimRaceKey);
    assert.equal(JSON.parse(claimRaceState.response_json).failureStage,"direct_provider_started");
    assert.equal(JSON.parse(claimRaceState.response_json).providerAttemptId,claimRaceClaimBody.providerAttemptId);

  } finally {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) delete globalThis.caches;
    else globalThis.caches = originalCaches;
  }
});
