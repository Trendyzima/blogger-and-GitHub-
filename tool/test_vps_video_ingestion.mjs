import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import {
  acknowledgeVpsVideoManifest,
  verifyVpsIngestRequestSignature,
  assertVpsVideoIngestReady,
  requestVpsVideoManifest,
  signVpsIngestRequest,
  validateVpsVideoManifest
} from "../worker/video-ingest-vps.ts";

const secret = "ab".repeat(32);
const nonce = "c".repeat(32);
const body = JSON.stringify({ job_id: "job_1234567890123456", blog_id: "123456789012345" });
const timestamp = 1_800_000_000_000;
const signed = await signVpsIngestRequest(secret, "POST", "/v1/jobs", body, timestamp, nonce);
const digest = createHash("sha256").update(body).digest("hex");
const canonical = ["POST", "/v1/jobs", String(Math.floor(timestamp / 1000)), nonce, digest].join("\n");
assert.equal(signed["X-Testagram-Signature"], createHmac("sha256", secret).update(canonical).digest("hex"));
assert.equal(signed["X-Testagram-Timestamp"], String(Math.floor(timestamp / 1000)));
assert.equal(signed["X-Testagram-Nonce"], nonce);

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
  VIDEO_INGEST_HMAC_KEY: secret,
  VIDEO_INGEST_ACCESS_CLIENT_ID: "access-client-id",
  VIDEO_INGEST_ACCESS_CLIENT_SECRET: "access-client-secret"
};
const ackBody = JSON.stringify({ request_id: "wake_1800000000", requested_at: new Date(1_800_000_000_000).toISOString() });
const ackPath = "/api/internal/instabox/wake/ack";
const ackTime = Date.now();
const ackNonce = "d".repeat(32);
const ackHeaders = new Headers(await signVpsIngestRequest(secret, "POST", ackPath, ackBody, ackTime, ackNonce));
assert.equal(await verifyVpsIngestRequestSignature(secret, "POST", ackPath, ackBody, ackHeaders, ackTime), true);
assert.equal(await verifyVpsIngestRequestSignature(secret, "POST", ackPath, ackBody + " ", ackHeaders, ackTime), false);
assert.equal(await verifyVpsIngestRequestSignature(secret, "POST", ackPath + "/wrong", ackBody, ackHeaders, ackTime), false);
assert.equal(await verifyVpsIngestRequestSignature(secret, "POST", ackPath, ackBody, ackHeaders, ackTime + 301_000), false);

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
  assert.equal(captured.init.headers["X-Testagram-Signature"].length, 64);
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

process.stdout.write("PASS signed VPS ingestion protocol, manifest TTL/quota validation, Blogger candidate bounds, Access headers, conditional validators and authenticated acknowledgment.\n");
