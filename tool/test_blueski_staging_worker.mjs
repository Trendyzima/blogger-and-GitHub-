import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStagingWorker } from "../blueski-staging-worker-core.ts";

const token = "test-only-staging-access-token";
const env = {
  TESTAGRAM_STAGING_ACCESS_TOKEN: token,
  TESTAGRAM_STAGING_MODE: "true",
  TESTAGRAM_BUILD_SHA: "a".repeat(40),
  TESTAGRAM_WORKER_SOURCE_FINGERPRINT: "b".repeat(64),
};
const calls = [];
const mainWorker = {
  async fetch(request) {
    calls.push(new URL(request.url).pathname);
    if (new URL(request.url).pathname === "/health") {
      return new Response(JSON.stringify({ ok: true, service: "blueski-api", buildSha: env.TESTAGRAM_BUILD_SHA }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
  },
};
const stagingWorker = createStagingWorker(mainWorker);
const productionWorkerSource = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const ctx = { waitUntil() {}, passThroughOnException() {} };

async function request(path, authorization = "Bearer " + token, method = "GET") {
  return stagingWorker.fetch(new Request("https://staging.invalid" + path, {
    method,
    headers: authorization ? { authorization } : {},
  }), env, ctx);
}

test("staging wrapper rejects unauthenticated requests without disclosing routes", async () => {
  const response = await request("/api/capabilities", "");
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(calls, []);
});

test("staging wrapper exposes immutable version only to authorized smoke probes", async () => {
  const response = await request("/__testagram/version");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "blueski-api",
    buildSha: "a".repeat(40),
    sourceFingerprint: "b".repeat(64),
  });
  assert.deepEqual(calls, []);
});

test("staging capability envelope matches the authoritative Main Worker contract", () => {
  assert.ok(productionWorkerSource.includes('p==="/api/capabilities"&&r.method==="GET"'));
  for (const field of [
    "nativeTextPublishing:true",
    "nativeMediaPublishing:true",
    "bloggerImagePublishing:true",
    "bloggerVideoPublishing:true",
    "bloggerVideoDirectUpload:false",
    'mediaStorage:"creator-owned-blogger"',
  ]) assert.ok(productionWorkerSource.includes(field), "Main Worker capability contract missing " + field);
});

test("staging wrapper normalizes a trailing slash on the capability probe", async () => {
  const response = await request("/api/capabilities/");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, "testagram-api");
  assert.equal(body.capabilities.mediaStorage, "creator-owned-blogger");
  assert.deepEqual(calls, []);
});

test("staging wrapper returns the Blogger ownership capability contract locally", async () => {
  const response = await request("/api/capabilities");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") || "", /application\/json/i);
  const body = await response.json();
  assert.equal(body.service, "testagram-api");
  assert.equal(body.capabilities.nativeTextPublishing, true);
  assert.equal(body.capabilities.nativeMediaPublishing, true);
  assert.equal(body.capabilities.bloggerImagePublishing, true);
  assert.equal(body.capabilities.bloggerVideoPublishing, true);
  assert.equal(body.capabilities.mediaStorage, "creator-owned-blogger");
  assert.equal(body.capabilities.bloggerVideoDirectUpload, false);
  assert.deepEqual(calls, [], "capability metadata must not invoke the production Worker");
});

test("staging wrapper forwards only the health smoke path and preserves health details", async () => {
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    service: "blueski-api",
    buildSha: "a".repeat(40),
  });
  assert.deepEqual(calls, ["/health"]);
});

test("staging wrapper refuses non-smoke paths and non-GET methods", async () => {
  const response = await request("/api/public/posts");
  assert.equal(response.status, 404);
  const post = await request("/api/capabilities", "Bearer " + token, "POST");
  assert.equal(post.status, 404);
  assert.deepEqual(calls, ["/health"]);
});

const stagingWorkflowSource = readFileSync(new URL("../.github/workflows/deploy-blueski-api.yml", import.meta.url), "utf8");

test("isolated staging reads the existing VAPID repository secrets and maps them to runtime names", () => {
  assert.ok(stagingWorkflowSource.includes("TESTAGRAM_VAPID_PUBLIC_KEY: ${{ secrets.TESTAGRAM_VAPID_PUBLIC_KEY }}"));
  assert.ok(stagingWorkflowSource.includes("TESTAGRAM_VAPID_PRIVATE_KEY: ${{ secrets.TESTAGRAM_VAPID_PRIVATE_KEY }}"));
  assert.ok(stagingWorkflowSource.includes("secrets.VAPID_PUBLIC_KEY = process.env.TESTAGRAM_VAPID_PUBLIC_KEY.trim()"));
  assert.ok(stagingWorkflowSource.includes("secrets.VAPID_PRIVATE_KEY = process.env.TESTAGRAM_VAPID_PRIVATE_KEY.trim()"));
  assert.ok(stagingWorkflowSource.includes("unset TESTAGRAM_VAPID_PUBLIC_KEY TESTAGRAM_VAPID_PRIVATE_KEY"));
  assert.ok(!stagingWorkflowSource.includes("BLUESKI_STAGING_VAPID_"));
});
