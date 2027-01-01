// Exercise the isolated preview with signed, duplicate, tampered, and conflicting deliveries.
import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";

const endpoint = process.env.WEBHOOK_PREVIEW_URL;
const secret = process.env.WEBHOOK_TEST_SECRET;
assert.ok(
  endpoint?.startsWith("https://") ||
    (process.env.WEBHOOK_ALLOW_LOCAL_HTTP === "true" && endpoint?.startsWith("http://127.0.0.1:")),
  "WEBHOOK_PREVIEW_URL must be HTTPS unless the explicitly enabled local D1 fallback is used",
);
assert.ok(secret && secret.length >= 32, "WEBHOOK_TEST_SECRET must be at least 32 characters");

const deliveryId = randomUUID();
const payload = {
  ref: "refs/heads/feature/project-wide-webhook-gateway",
  repository: { full_name: "Trendyzima/blogger-and-GitHub-" },
  sender: { login: "blueski-preview-ci" },
};
const body = JSON.stringify(payload);
const payloadSha256 = createHash("sha256").update(body).digest("hex");
function signature(value) {
  return "sha256=" + createHmac("sha256", secret).update(value).digest("hex");
}
async function send(value, sig, id = deliveryId) {
  const url = endpoint.replace(/\/$/, "") + "/api/webhooks/github";
  // Cloudflare may take over a minute to propagate a newly created
  // workers.dev script across edge locations. Retry only the known Cloudflare workers.dev script-not-found placeholder (HTML or error 1042 JSON), never an application JSON response.
  for (let attempt = 0; attempt < 24; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-github-event": "push",
        "x-github-delivery": id,
        "x-hub-signature-256": sig,
      },
      body: value,
      signal: AbortSignal.timeout(10000),
    });
    // workers.dev can briefly return an edge-level "Script not found" page
    // after deployment while the route propagates. Retry only that known
    // platform page (404, or 500 with the exact platform marker); never hide
    // application JSON failures or unrelated upstream errors.
    const contentType = response.headers.get("content-type") || "";
    if (response.status === 404 || response.status === 500 || response.status === 503) {
      const responseText = await response.text();
      const platformNotReady = (contentType.includes("text/html") &&
        (response.status === 404 || responseText.includes("Script not found"))) ||
        (response.status === 404 && /"error_code"\s*:\s*1042|"error_name"\s*:\s*"workers_dev_script_not_found"/.test(responseText));
      const secretBindingNotReady = response.status === 503 &&
        contentType.includes("application/json") &&
        /Webhook receiver secret is not configured|Webhook receiver is not enabled/.test(responseText);
      if ((platformNotReady || secretBindingNotReady) && attempt < 23) {
        console.warn("Isolated workers.dev preview is still propagating; retrying only the known platform-not-ready response.");
        await new Promise(resolve => setTimeout(resolve, Math.min(5000, 1000 * (attempt + 1))));
        continue;
      }
      return new Response(responseText, { status: response.status, headers: response.headers });
    }
    return response;
  }
  throw new Error("Preview endpoint did not become reachable after deployment.");
}

const accepted = await send(body, signature(body));
const acceptedText = await accepted.text();
let acceptedJson;
try { acceptedJson = JSON.parse(acceptedText); } catch { acceptedJson = { raw: acceptedText.slice(0, 1000) }; }
if (
  accepted.status === 503 &&
  acceptedJson?.code === "d1_daily_write_limit_exceeded" &&
  process.env.ALLOW_D1_QUOTA_FALLBACK === "true"
) {
  if (process.env.GITHUB_OUTPUT) {
    const fs = await import("node:fs");
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "remote_quota_blocked=true\n");
  }
  console.log(JSON.stringify({
    endpoint: new URL(endpoint).host,
    remoteD1: "BLOCKED_BY_DAILY_ROW_WRITE_QUOTA",
    localD1Fallback: "REQUIRED",
  }));
  process.exit(0);
}
assert.equal(accepted.status, 202, `valid signed delivery must be accepted; received HTTP ${accepted.status}: ${JSON.stringify(acceptedJson)}`);
assert.equal(acceptedJson.accepted, true);
assert.equal(acceptedJson.status, "pending", "delivery must enter the durable outbox without requiring a dispatch credential");
assert.match(acceptedJson.eventId, /^[0-9a-f-]{36}$/i);

const pollUrl = endpoint.replace(/\/$/, "") + "/api/webhooks/github/outbox/pending?limit=25";
let polled = null;
for (let attempt = 0; attempt < 24; attempt++) {
  const response = await fetch(pollUrl, {
    headers: { accept: "application/json", "cache-control": "no-cache" },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const contentType = response.headers.get("content-type") || "";
  const responseText = await response.text();
  const platformNotReady = (contentType.includes("text/html") &&
        (response.status === 404 || responseText.includes("Script not found"))) ||
        (response.status === 404 && /"error_code"\s*:\s*1042|"error_name"\s*:\s*"workers_dev_script_not_found"/.test(responseText));
  if (platformNotReady && attempt < 23) {
    console.warn("Isolated workers.dev preview poll route is still propagating; retrying only Cloudflare error 1042.");
    await new Promise(resolve => setTimeout(resolve, Math.min(5000, 1000 * (attempt + 1))));
    continue;
  }
  polled = { status: response.status, text: responseText };
  break;
}
assert.ok(polled, "metadata-only outbox poll endpoint did not return a response");
assert.equal(polled.status, 200, `metadata-only outbox poll endpoint must be available; received HTTP ${polled.status}: ${polled.text.slice(0, 1000)}`);
const pollJson = JSON.parse(polled.text);
assert.equal(pollJson.ok, true);
const polledEvent = pollJson.events.find(item => item.event_id === acceptedJson.eventId);
assert.ok(polledEvent, "accepted event must be visible to the tokenless Actions Rank poller");
assert.equal(polledEvent.delivery_id, deliveryId);
assert.equal(polledEvent.event_name, "push");
assert.equal(polledEvent.repository, "Trendyzima/blogger-and-GitHub-");
assert.equal(polledEvent.payload_sha256, payloadSha256);
assert.equal(polledEvent.correlation_id, "blueski-webhook:" + deliveryId);
assert.equal(JSON.stringify(polledEvent).includes("private commit text"), false);

const duplicate = await send(body, signature(body));
assert.equal(duplicate.status, 202, "same signed delivery must be idempotent");
const duplicateJson = await duplicate.json();
assert.equal(duplicateJson.duplicate, true);
assert.equal(duplicateJson.eventId, acceptedJson.eventId);

const tampered = await send(body + " ", signature(body));
assert.equal(tampered.status, 401, "tampered raw body must fail HMAC verification");

const changedPayload = JSON.stringify({ ...payload, ref: "refs/heads/attacker" });
const collision = await send(changedPayload, signature(changedPayload));
assert.equal(collision.status, 409, "reused delivery ID with a different signed payload must conflict");

if (process.env.GITHUB_OUTPUT) {
  const fs = await import("node:fs");
  fs.appendFileSync(process.env.GITHUB_OUTPUT, "event_id=" + acceptedJson.eventId + "\n");
  fs.appendFileSync(process.env.GITHUB_OUTPUT, "delivery_id=" + deliveryId + "\n");
  fs.appendFileSync(process.env.GITHUB_OUTPUT, "payload_sha256=" + payloadSha256 + "\n");
}
console.log(JSON.stringify({
  eventId: acceptedJson.eventId,
  deliveryId,
  payloadSha256,
  endpoint: new URL(endpoint).host,
  validSignedDelivery: "PASS",
  duplicateIdempotency: "PASS",
  tamperedBodyRejected: "PASS",
  deliveryIdPayloadConflict: "PASS",
  tokenlessOutboxPolling: "PASS",
  outboxStatus: acceptedJson.status,
}));