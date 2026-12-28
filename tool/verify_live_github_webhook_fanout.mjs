import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const eventId = process.env.EVENT_ID;
const deliveryId = process.env.DELIVERY_ID;
const payloadSha256 = process.env.PAYLOAD_SHA256;
assert.match(eventId || "", /^[0-9a-f-]{36}$/i, "EVENT_ID must be a UUID");

const nodes = [
  ["main", "Trendyzima/blogger-and-GitHub-"],
  ["flutter", "Trendyzima/testagram-flutter-client-"],
  ["api-contracts", "Trendyzima/testagram-api"],
  ["actions-rank", "Trendyzima/actions-rank"],
  ["federation", "Trendyzima/federation"],
  ["cdn-compat", "Trendyzima/cdn-"],
  ["algorithm", "Trendyzima/the-algorithm"],
  ["community-notes", "Trendyzima/communitynotes"],
  ["video-staging", "Trendyzima/Testagram-backend-"],
  ["data-centre", "Trendyzima/Testagram-data-centre-"],
];

const base = "https://raw.githubusercontent.com/";
const localD1 = process.env.D1_MODE === "local";
const scheduledUrl = process.env.WEBHOOK_SCHEDULED_URL || "";
const outboxTriggerUrl = process.env.WEBHOOK_OUTBOX_TRIGGER_URL || "";
const outboxTestToken = process.env.WEBHOOK_TEST_CONTROL_TOKEN || "";
let lastScheduleTick = 0;
let firstOutboxClaimHandled = false;
async function tickLocalSchedule() {
  if (Date.now() - lastScheduleTick < 20000) return;
  lastScheduleTick = Date.now();
  if (outboxTriggerUrl && outboxTestToken) {
    const trigger = new URL(outboxTriggerUrl);
    trigger.searchParams.set("delivery_id", process.env.DELIVERY_ID || "");
    const response = await fetch(trigger, {
      method: "POST",
      headers: { "x-blueski-webhook-test-token": outboxTestToken },
      signal: AbortSignal.timeout(15000),
    });
    const bodyText = await response.text();
    if (!response.ok) {
      throw new Error("Local outbox trigger returned HTTP " + response.status + ": " + bodyText.slice(0, 300));
    }
    let result;
    try { result = JSON.parse(bodyText); } catch { throw new Error("Local outbox trigger returned invalid JSON"); }
    console.log("Local outbox trigger:", bodyText.slice(0, 500));
    if (result.deadLettered > 0 || result.outbox?.status === "dead_letter") {
      throw new Error("Local webhook outbox dead-lettered an event: " + bodyText.slice(0, 500));
    }
    if (result.outbox?.status === "retry" && result.outbox?.last_error_code) {
      throw new Error("Actions Rank dispatch is retrying with " + result.outbox.last_error_code);
    }
    if (!firstOutboxClaimHandled && result.claimed > 0) {
      firstOutboxClaimHandled = true;
      if (result.dispatched === 0 && result.acknowledged === 0) {
        throw new Error("First local outbox claim did not dispatch to Actions Rank: " + bodyText.slice(0, 500));
      }
    }
  }
  if (scheduledUrl) {
    const response = await fetch(scheduledUrl, { signal: AbortSignal.timeout(10000) });
    const body = await response.text();
    if (!response.ok) throw new Error("Local scheduled Worker returned HTTP " + response.status + ": " + body.slice(0, 300));
  }
}
async function readJson(url) {
  const retryDelays = [500, 1000, 2000, 4000];
  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        headers: { accept: "application/json", "cache-control": "no-cache" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      if (attempt === retryDelays.length) return null;
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
      continue;
    }
    if (response.status === 404) return null;
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = Number(response.headers.get("retry-after"));
      await response.body?.cancel().catch(() => undefined);
      if (attempt === retryDelays.length) return null;
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(15000, retryAfter * 1000)
        : retryDelays[attempt];
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    }
    if (!response.ok) throw new Error("GitHub raw HTTP " + response.status);
    return await response.json();
  }
  return null;
}
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}
async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function findRows(value, found = []) {
  if (Array.isArray(value)) for (const item of value) findRows(item, found);
  else if (value && typeof value === "object") {
    if (Array.isArray(value.results)) found.push(...value.results);
    else for (const item of Object.values(value)) findRows(item, found);
  }
  return found;
}


if (localD1) {
  await tickLocalSchedule();
  const sql = "SELECT status FROM github_webhook_outbox WHERE delivery_id='" + deliveryId + "'";
  const args = ["wrangler", "d1", "execute", process.env.DB_NAME, "--local", "--config", process.env.CONFIG, "--command", sql, "--json"];
  const raw = execFileSync("npx", args, { encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
  const start = Math.min(...[raw.indexOf("["), raw.indexOf("{")].filter(x => x >= 0));
  assert.ok(Number.isFinite(start), "Wrangler local D1 query did not return JSON");
  const rows = findRows(JSON.parse(raw.slice(start)));
  assert.equal(rows[0]?.status, "dispatched", "local D1 outbox did not persist the controlled dispatch state");
  console.log(JSON.stringify({ eventId, deliveryId, localD1: "PASS", outboxStatus: rows[0].status, remoteFanout: "verified separately by isolated preview" }));
  process.exit(0);
}

let event = null;
const eventUrl = base + "Trendyzima/actions-rank/testagram-mesh-events/mesh/events/" + eventId + ".json";
const eventDeadline = Date.now() + 10 * 60 * 1000;
while (Date.now() < eventDeadline && !event) {
  await tickLocalSchedule();
  event = await readJson(eventUrl);
  if (!event) await new Promise(resolve => setTimeout(resolve, 15000));
}
assert.ok(event, "Actions Rank did not publish the immutable event ledger record within five minutes");
assert.equal(event.schema_version, 1);
assert.equal(event.event_id, eventId);
assert.equal(event.event_type, "webhook.received");
assert.equal(event.producer, "actions-rank");
assert.equal(event.contract_version, "v1");
assert.ok(Number.isFinite(Date.parse(event.occurred_at)));
assert.match(event.source_commit, /^[a-f0-9]{40}$/);
assert.match(payloadSha256 || "", /^[a-f0-9]{64}$/);
assert.equal(event.payload_ref, "blueski:webhook:main:" + deliveryId + ":push:" + payloadSha256, "ledger event must bind the exact signed request digest");
const expectedDigest = await sha256Hex(canonical(event));

const deadline = Date.now() + 30 * 60 * 1000;
let verified = new Map();
while (Date.now() < deadline && verified.size < nodes.length) {
  await tickLocalSchedule();
  const receipts = await Promise.all(nodes.map(async ([nodeId, repository]) => {
    const url = base + repository + "/testagram-mesh-acknowledgments/.testagram/mesh/acks/" + eventId + ".json";
    const ack = await readJson(url);
    if (!ack) return null;
    assert.equal(ack.event_id, eventId, "receipt event ID mismatch for " + nodeId);
    assert.equal(ack.event_digest, expectedDigest, "receipt digest mismatch for " + nodeId);
    assert.equal(ack.node_id, nodeId, "receipt node ID mismatch for " + nodeId);
    assert.equal(ack.repository, repository, "receipt repository mismatch for " + nodeId);
    assert.equal(ack.schema_version, 1, "ack schema mismatch for " + nodeId);
    assert.equal(ack.ack_status, "accepted", "receiver rejected event: " + nodeId);
    assert.equal(ack.source_commit, event.source_commit, "source commit mismatch for " + nodeId);
    assert.equal(ack.correlation_id, event.correlation_id, "correlation mismatch for " + nodeId);
    assert.match(ack.receiver_commit, /^[a-f0-9]{40}$/, "receiver commit is not immutable for " + nodeId);
    assert.match(ack.verifier_commit, /^[a-f0-9]{40}$/, "verifier commit is not immutable for " + nodeId);
    assert.ok(Number.isFinite(Date.parse(ack.received_at)), "ack timestamp invalid for " + nodeId);
    assert.equal(Object.prototype.hasOwnProperty.call(ack, "rejection_code"), false, "accepted ack carries rejection code for " + nodeId);
    return [nodeId, repository];
  }));
  for (const receipt of receipts) if (receipt) verified.set(receipt[0], receipt[1]);
  if (verified.size < nodes.length) {
    console.log("Verified independent receipts: " + verified.size + "/10");
    await new Promise(resolve => setTimeout(resolve, 20000));
  }
}
assert.equal(verified.size, 10, "ten-repository fan-out did not produce ten matching accepted receipts");

let outboxStatus = null;
const sql = "SELECT status FROM github_webhook_outbox WHERE delivery_id='" + deliveryId + "'";
const statusDeadline = Date.now() + 3 * 60 * 1000;
while (Date.now() < statusDeadline && outboxStatus !== "acknowledged") {
  await tickLocalSchedule();
  const args = ["wrangler", "d1", "execute", process.env.DB_NAME];
  args.push(localD1 ? "--local" : "--remote");
  args.push("--config", process.env.CONFIG, "--command", sql, "--json");
  const raw = execFileSync("npx", args, { encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
  const start = Math.min(...[raw.indexOf("["), raw.indexOf("{")].filter(x => x >= 0));
  assert.ok(Number.isFinite(start), "Wrangler D1 query did not return JSON");
  const parsed = JSON.parse(raw.slice(start));
  const rows = findRows(parsed);
  outboxStatus = rows[0]?.status || null;
  if (outboxStatus !== "acknowledged") await new Promise(resolve => setTimeout(resolve, 15000));
}
assert.equal(outboxStatus, "acknowledged", "Worker outbox did not reach acknowledged after all ten receipts");

console.log(JSON.stringify({
  eventId,
  eventDigest: expectedDigest,
  acceptedReceipts: [...verified.entries()].map(([node_id, repository]) => ({ node_id, repository })),
  outboxStatus,
  fanout: "PASS",
}));
