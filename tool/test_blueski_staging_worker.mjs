import test from "node:test";
import assert from "node:assert/strict";
import stagingWorker from "../blueski-staging-worker.ts";

const token = "test-only-staging-access-token";
const env = {
  TESTAGRAM_STAGING_ACCESS_TOKEN: token,
  TESTAGRAM_STAGING_MODE: "true",
  TESTAGRAM_BUILD_SHA: "a".repeat(40),
  TESTAGRAM_WORKER_SOURCE_FINGERPRINT: "b".repeat(64),
};
const ctx = { waitUntil() {}, passThroughOnException() {} };

async function request(path, authorization = "Bearer " + token) {
  return stagingWorker.fetch(new Request("https://staging.invalid" + path, {
    method: "GET",
    headers: authorization ? { authorization } : {},
  }), env, ctx);
}

test("staging wrapper rejects unauthenticated requests without disclosing routes", async () => {
  const response = await request("/api/capabilities", "");
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("staging wrapper exposes immutable version only to authorized smoke probes", async () => {
  const response = await request("/__testagram/version");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "blueski-api",
    buildSha: "a".repeat(40),
    sourceFingerprint: "b".repeat(64),
  });
});

test("staging wrapper returns the Blogger ownership capability contract locally", async () => {
  const response = await request("/api/capabilities");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") || "", /application\\/json/i);
  const body = await response.json();
  assert.equal(body.service, "testagram-api");
  assert.equal(body.capabilities.nativeTextPublishing, true);
  assert.equal(body.capabilities.nativeMediaPublishing, true);
  assert.equal(body.capabilities.bloggerImagePublishing, true);
  assert.equal(body.capabilities.bloggerVideoPublishing, true);
  assert.equal(body.capabilities.mediaStorage, "creator-owned-blogger");
  assert.equal(body.capabilities.bloggerVideoDirectUpload, false);
});

test("staging wrapper refuses non-smoke paths and non-GET methods", async () => {
  const response = await request("/api/public/posts");
  assert.equal(response.status, 404);
  const post = await stagingWorker.fetch(new Request("https://staging.invalid/api/capabilities", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
  }), env, ctx);
  assert.equal(post.status, 404);
});
