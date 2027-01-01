import assert from "node:assert/strict";

import {
  acknowledgeVpsVideoManifest,
  verifyVpsIngestAccessToken,
  assertVpsVideoIngestReady,
  requestVpsVideoManifest,
  validateVpsVideoManifest
} from "../worker/video-ingest-vps.ts";

const nonce = "c".repeat(32);
const accessEnv = {
  VIDEO_INGEST_ACCESS_CLIENT_ID: "access-client-id",
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: "access-client-secret",
  VIDEO_INGEST_HMAC_KEY: "v".repeat(64)
};
const hex = (bytes) => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
async function signedRequest(env, method, path, body = "", timestamp = String(Math.floor(Date.now() / 1000)), requestNonce = nonce) {
  const bodyDigest = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const canonical = [method.toUpperCase(), path, timestamp, requestNonce, bodyDigest].join("\\n");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env.VIDEO_INGEST_HMAC_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(canonical)));
  return new Request("https://api.blueski.top" + path, {
    method,
    headers: {
      "CF-Access-Client-Id": env.VIDEO_INGEST_ACCESS_CLIENT_ID,
      "CF-Access-Client-Secret": env.VIDEO_INGEST_ACCESS_CLIENT_SECRET,
      "X-Testagram-Timestamp": timestamp,
      "X-Testagram-Nonce": requestNonce,
      "X-Testagram-Signature": signature
    },
    body
  });
}
const timestamp = String(Math.floor(Date.now() / 1000));
const accessBody = JSON.stringify({ request_id: "wake_1800000000" });
const accessRequest = await signedRequest(accessEnv, "POST", "/api/internal/instabox/wake/ack", accessBody);
assert.equal(await verifyVpsIngestAccessToken(accessEnv, accessRequest, accessBody), true);
const wrongAccessHeaders = new Headers(accessRequest.headers);
wrongAccessHeaders.set("CF-Access-Client-Secret", "wrong-secret");
assert.equal(await verifyVpsIngestAccessToken(accessEnv, new Request(accessRequest, { headers: wrongAccessHeaders }), accessBody), false);
const staleRequest = await signedRequest(accessEnv, "POST", "/api/internal/instabox/wake/ack", accessBody, String(Number(timestamp) - 301), "s".repeat(32));
assert.equal(await verifyVpsIngestAccessToken(accessEnv, staleRequest, accessBody), false);
assert.equal(await verifyVpsIngestAccessToken(accessEnv, new Request("https://api.blueski.top/api/internal/instabox/wake/ack", { method: "POST" }), ""), false);
assert.equal(await verifyVpsIngestAccessToken(accessEnv, accessRequest, accessBody + " "), false);

const now = Date.now();
const manifest = {
  job_id: "job_1234567890123456",
  blog_id: "123456789012345",
  created_at: new Date(now - 1000).toISOString(),
  expires_at: new Date(now + 60 * 60 * 1000).toISOString(),
  etag: '"feed-v1"',
  last_modified: new Date(now - 2000).toUTCString(),
  candidates: [{
    post_id: "987654321012345",
    post_url: "https://creator.blogspot.com/2026/12/video.html",
    title: "A public Blogger video",
    author: "Creator",
    published: new Date(now - 5000).toISOString(),
    updated: new Date(now - 4000).toISOString(),
    has_video: true,
    content_hash: "a".repeat(64)
  }]
};
const parsed = validateVpsVideoManifest(manifest, manifest.job_id, manifest.blog_id, now);
assert.equal(parsed.candidates.length, 1);
assert.equal(parsed.candidates[0].post_url, manifest.candidates[0].post_url);
assert.equal(parsed.etag, '"feed-v1"');

assert.throws(() => validateVpsVideoManifest({ ...manifest, blog_id: "999999999999999" }, manifest.job_id, manifest.blog_id, now), /identity/);
assert.throws(() => validateVpsVideoManifest({ ...manifest, expires_at: new Date(now - 1).toISOString() }, manifest.job_id, manifest.blog_id, now), /ttl/);
assert.throws(() => validateVpsVideoManifest({ ...manifest, etag: "bad\r\nheader" }, manifest.job_id, manifest.blog_id, now), /validator/);
assert.throws(() => validateVpsVideoManifest({ ...manifest, candidates: [{ ...manifest.candidates[0], has_video: false }] }, manifest.job_id, manifest.blog_id, now), /candidate/);

const env = {
  VIDEO_INGEST_URL: "https://ingest.blueski.top",
  VIDEO_INGEST_ACCESS_CLIENT_ID: "access-client-id",
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: "access-client-secret",
  VIDEO_INGEST_HMAC_KEY: "v".repeat(64)
};
const ackBody = JSON.stringify({ request_id: "wake_1800000000", requested_at: new Date(1_800_000_000_000).toISOString() });
const ackRequest = await signedRequest(env, "POST", "/api/internal/instabox/wake/ack", ackBody, String(Math.floor(Date.now() / 1000)), "d".repeat(32));
assert.equal(await verifyVpsIngestAccessToken(env, ackRequest, ackBody), true);
assert.equal(await verifyVpsIngestAccessToken(env, new Request("https://api.blueski.top/api/internal/instabox/wake/ack", { method: "POST" }), ""), false);


const originalFetch = globalThis.fetch;
let captured;
try {
  const observed = [];
  globalThis.fetch = async (url, init) => {
    captured = { url: new URL(String(url)), init };
    observed.push(captured);
    if (init.method === "GET") {
      return new Response(JSON.stringify({ ready: true, role: "metadata-ingest", spool_bytes: 0 }), { status: 200 });
    }
    return new Response(JSON.stringify(manifest), { status: 200, headers: { "content-type": "application/json" } });
  };
  const received = await requestVpsVideoManifest(env, {
    job_id: manifest.job_id,
    blog_id: manifest.blog_id,
    etag: '"feed-old"',
    last_modified: new Date(now - 10_000).toUTCString()
  });
  assert.equal(received.job_id, manifest.job_id);
  assert.equal(observed.length, 2);
  assert.equal(observed[0].url.pathname, "/readyz");
  assert.equal(observed[0].init.method, "GET");
  assert.equal(observed[0].init.headers["CF-Access-Client-Id"], "access-client-id");
  assert.equal(captured.url.origin, "https://ingest.blueski.top");
  assert.equal(captured.url.pathname, "/v1/jobs");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers["CF-Access-Client-Id"], "access-client-id");
  assert.equal(captured.init.headers["CF-Access-Client-Secret"], "access-client-secret");
  const sent = JSON.parse(captured.init.body);
  assert.equal(sent.etag, '"feed-old"');
  assert.equal(sent.last_modified, new Date(now - 10_000).toUTCString());

  let requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    if (requestCount === 1) return new Response(JSON.stringify({ ready: true, role: "metadata-ingest" }), { status: 200 });
    return new Response("admission paused", { status: 429, headers: { "retry-after": "300" } });
  };
  await assert.rejects(requestVpsVideoManifest(env, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }), /vps_ingest_http_429/);
  assert.equal(requestCount, 2);

  requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    if (requestCount === 1) return new Response(JSON.stringify({ ready: true, role: "metadata-ingest" }), { status: 200 });
    return new Response("upstream unavailable", { status: 503 });
  };
  await assert.rejects(requestVpsVideoManifest(env, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }), /not_ready/);
  assert.equal(requestCount, 2);

  requestCount = 0;
  globalThis.fetch = async () => {
    requestCount += 1;
    if (requestCount === 1) return new Response(JSON.stringify({ ready: true, role: "metadata-ingest" }), { status: 200 });
    throw new TypeError("machine paused during submission");
  };
  await assert.rejects(requestVpsVideoManifest(env, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }), /not_ready/);
  assert.equal(requestCount, 2);

  globalThis.fetch = async (url, init) => {
    captured = { url: new URL(String(url)), init };
    return new Response(null, { status: 204 });
  };
  await acknowledgeVpsVideoManifest(env, manifest.job_id);
  assert.equal(captured.url.pathname, "/v1/jobs/" + manifest.job_id);
  assert.equal(captured.init.method, "DELETE");
  assert.equal(captured.init.headers["CF-Access-Client-Id"], "access-client-id");
  assert.equal(captured.init.headers["CF-Access-Client-Secret"], "access-client-secret");
  assert.ok(captured.init.headers["X-Testagram-Nonce"]);
  assert.match(captured.init.headers["X-Testagram-Signature"], /^[a-f0-9]{64}$/);
  globalThis.fetch = async () => new Response(JSON.stringify({ ready: false, role: "metadata-ingest" }), { status: 503 });
  await assert.rejects(assertVpsVideoIngestReady(env), /not_ready/);
  await assert.rejects(requestVpsVideoManifest(env, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }), /not_ready/);
  globalThis.fetch = async () => new Response("denied", { status: 403 });
  await assert.rejects(assertVpsVideoIngestReady(env), /access_denied/);
  globalThis.fetch = async () => { throw new TypeError("network unavailable"); };
  await assert.rejects(assertVpsVideoIngestReady(env), /not_ready/);

} finally {
  globalThis.fetch = originalFetch;
}

await assert.rejects(
  requestVpsVideoManifest({ ...env, VIDEO_INGEST_URL: "http://ingest.blueski.top" }, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }),
  /endpoint_not_allowed/
);
await assert.rejects(
  requestVpsVideoManifest({ ...env, VIDEO_INGEST_ACCESS_CLIENT_SECRET: "" }, {
    job_id: manifest.job_id, blog_id: manifest.blog_id
  }),
  /not_configured/
);

process.stdout.write("PASS Access-authenticated VPS ingestion protocol, manifest TTL/quota validation, Blogger candidate bounds, Access headers, conditional validators and authenticated acknowledgment.\n");
