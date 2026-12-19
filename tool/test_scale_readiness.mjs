import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker,schema,wrangler,scaleContract] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../wrangler.toml", import.meta.url), "utf8"),
  readFile(new URL("../docs/MILLION_MEMBER_SCALE_AND_SOCIAL_INTEGRATION.md", import.meta.url), "utf8"),
]);

test("production edge admission limiters are bound for API writes, federation and Blogger", () => {
  for (const binding of ["API_RATE_LIMITER", "FEDERATION_RATE_LIMITER", "BLOGGER_RATE_LIMITER"]) {
    assert.match(wrangler, new RegExp("name = \"" + binding + "\""));
    assert.ok(worker.includes(binding), "Worker must consume " + binding);
  }
  assert.match(worker, /edge\.limit\(\{key:await digest\(scope\+"\|"+subject\),delta\}\)/);
});

test("D1 fallback rate-limit buckets are hashed, indexed and bounded by scheduled cleanup", () => {
  assert.match(worker, /const bucket=await digest\(scope\+"\|"+subject\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS rate_limits\(bucket_key TEXT PRIMARY KEY/);
  assert.match(schema, /idx_rate_limits_window ON rate_limits\(window_start\)/);
  assert.match(worker, /DELETE FROM rate_limits WHERE window_start</);
  assert.match(worker, /now-172800/);
});

test("capacity contract explicitly separates a target from measured production capacity", () => {
  assert.match(scaleContract, /does not claim a measured million-member capacity/);
  assert.match(scaleContract, /1k, 5k and 10k peak requests\/second/);
  assert.match(scaleContract, /No capacity claim or social integration is complete/);
  assert.match(scaleContract, /Bluesky AT Protocol is a separate, not-yet-contracted adapter/);
});
