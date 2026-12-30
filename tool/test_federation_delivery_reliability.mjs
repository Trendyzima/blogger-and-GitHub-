import test from "node:test";
import assert from "node:assert/strict";
import { federationDeliveryDomain, federationRetryDelaySeconds } from "../worker/federation.ts";

test("delivery retries use capped exponential backoff with bounded jitter", () => {
  assert.equal(federationRetryDelaySeconds(1, () => 0), 30);
  assert.equal(federationRetryDelaySeconds(1, () => 1), 36);
  assert.equal(federationRetryDelaySeconds(2, () => 0), 60);
  assert.equal(federationRetryDelaySeconds(2, () => 1), 72);
  assert.equal(federationRetryDelaySeconds(100, () => 1), 21600);
  assert.ok(federationRetryDelaySeconds(3, () => 0.5) >= 120);
  assert.ok(federationRetryDelaySeconds(3, () => 0.5) <= 144);
});

test("delivery throttling keys are normalized remote hostnames", () => {
  assert.equal(federationDeliveryDomain("https://Mastodon.Social/inbox"), "mastodon.social");
  assert.equal(federationDeliveryDomain("https://social.example.org:443/inbox"), "social.example.org");
  assert.throws(() => federationDeliveryDomain("http://mastodon.social/inbox"), /Unsafe|HTTPS/);
  assert.throws(() => federationDeliveryDomain("https://127.0.0.1/inbox"), /reserved|Private/i);
  assert.throws(() => federationDeliveryDomain("https://93.184.216.34/inbox"), /IP literals|DNS hostnames/i, "direct public IP literals are not valid federation hosts either");
  assert.throws(() => federationDeliveryDomain("https://mastodon.social:8443/inbox"), /port/i);
  assert.throws(() => federationDeliveryDomain("https://localhost./inbox"), /Unsafe remote hostname/);
  assert.throws(() => federationDeliveryDomain("https://cache.local./inbox"), /Unsafe remote hostname/);
  assert.throws(() => federationDeliveryDomain("https://metadata.internal./inbox"), /Unsafe remote hostname/);
  assert.throws(() => federationDeliveryDomain("https://mastodon.example/inbox"), /Unsafe remote hostname/, "RFC 2606 reserved example TLDs must not be used as remote delivery hosts");
  assert.equal(federationDeliveryDomain("https://mastodon.social./inbox"), "mastodon.social");
});
