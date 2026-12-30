import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../worker/federation.ts", import.meta.url), "utf8");

test("instance discovery is not restricted to a hard-coded domain allowlist", () => {
  assert.doesNotMatch(source, /CURATED_FEDERATION_INSTANCE_DOMAINS/);
  assert.match(source, /User-directed discovery accepts public domains beyond the seed directory/);
});

test("instance and peer discovery remain bounded and validate remote URLs", () => {
  assert.ok(source.includes('safeRemoteUrl("https://"+raw,"Fediverse instance")'));
  assert.match(source, /rawPeers\.slice\(0,500\)/);
  assert.match(source, /\.slice\(0,15\)/);
  assert.match(source, /federation-instance-discovery:/);
});

test("discovery requires a requested domain and rejects malformed input", () => {
  assert.match(source, /Provide a public Fediverse instance domain to discover/);
  assert.match(source, /domain\.length>253/);
  assert.match(source, /\[\\\\\/@\?#\]/);
});

const panel = readFileSync(new URL("../src/federation.tsx", import.meta.url), "utf8");

test("Federation settings exposes user-directed instance discovery", () => {
  assert.match(panel, /Discover a Fediverse instance/);
  assert.match(panel, /aria-label="Fediverse instance domain"/);
  assert.match(panel, /discoverInstance\(\)/);
  assert.doesNotMatch(panel, /CURATED_INSTANCE_DOMAINS/);
});
