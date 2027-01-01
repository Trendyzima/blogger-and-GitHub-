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

const [schema, identityMigration, feedMigration, sessionRevocationMigration] = await Promise.all([
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261227_blogger_onboarding_google_identity_columns.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261231_public_feed_generation.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20270101_auth_session_revocations.sql", import.meta.url), "utf8"),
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

  const publishRateLimitKey = await sha256("blogger:publish:" + blogId + "|" + userId);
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
    BLOGGER_RATE_LIMITER: {
      async limit({ key }) {
        return { success: key !== publishRateLimitKey };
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
  const row = async () => db.prepare("SELECT status,response_json FROM publish_requests WHERE idempotency_key=?")
    .bind(operationKey).first();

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

  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const providerCalls = [];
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
    if (url.hostname === "www.googleapis.com" && url.pathname.endsWith("/posts/" + postId)) {
      return new Response(JSON.stringify(providerPost), {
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
    // A hybrid retry after direct admission must stop at Main's D1 claim and
    // must not contact the VPS or Blogger provider.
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
    assert.equal(providerCalls.length, 0);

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
    const [hybridReconcileRace, ...receipts] = await Promise.all([
      callWorker("/api/posts", { blogId, title, content: body, labels, draft: false }, { "Idempotency-Key": operationKey }),
      callWorker("/api/posts/direct-reconcile", { blogId, postId, idempotencyKey: operationKey }),
      callWorker("/api/posts/direct-reconcile", { blogId, postId, idempotencyKey: operationKey }),
    ]);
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
    assert.equal(providerCalls.filter(call => call.url.includes("/token")).length, 1);
    assert.equal(providerCalls.filter(call => call.url.includes("/posts/" + postId)).length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalCaches === undefined) delete globalThis.caches;
    else globalThis.caches = originalCaches;
  }
});
