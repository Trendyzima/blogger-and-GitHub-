import assert from "node:assert/strict";

const outboxUrl = process.env.WEBHOOK_OUTBOX_URL;
const eventId = process.env.EVENT_ID;
const deliveryId = process.env.DELIVERY_ID;
const payloadSha256 = process.env.PAYLOAD_SHA256;
assert.ok(outboxUrl?.startsWith("https://"), "WEBHOOK_OUTBOX_URL must be HTTPS");
assert.match(eventId || "", /^[0-9a-f-]{36}$/i, "EVENT_ID must be a UUID");
assert.match(deliveryId || "", /^[0-9a-f-]{36}$/i, "DELIVERY_ID must be a UUID");
assert.match(payloadSha256 || "", /^[a-f0-9]{64}$/, "PAYLOAD_SHA256 must be a SHA-256 digest");

const response = await fetch(new URL("/api/webhooks/github/outbox/pending?limit=25", outboxUrl), {
  headers: { accept: "application/json", "cache-control": "no-cache" },
  cache: "no-store",
  signal: AbortSignal.timeout(10000),
});
assert.equal(response.status, 200, "metadata-only tokenless outbox endpoint must respond successfully");
const result = await response.json();
assert.equal(result.ok, true);
assert.ok(Array.isArray(result.events));
const event = result.events.find(item => item.event_id === eventId);
assert.ok(event, "expected event must be available to the scheduled Actions Rank poller");
assert.equal(event.delivery_id, deliveryId);
assert.equal(event.payload_sha256, payloadSha256);
assert.equal(event.event_name, "push");
assert.equal(event.repository, "Trendyzima/blogger-and-GitHub-");
assert.equal(event.correlation_id, "blueski-webhook:" + deliveryId);
assert.equal(JSON.stringify(event).includes("private commit text"), false);

console.log(JSON.stringify({
  eventId,
  deliveryId,
  tokenlessOutboxPoll: "PASS",
  metadataOnly: "PASS",
  crossRepositoryPatRequired: false,
}));
