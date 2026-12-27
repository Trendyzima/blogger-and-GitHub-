import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { processGitHubWebhookOutbox } from "../worker/github-webhook-outbox.ts";

const eventId = "123e4567-e89b-12d3-a456-426614174000";
const deliveryId = "123e4567-e89b-12d3-a456-426614174001";
const metadata = { eventId, deliveryId, eventName: "push", repository: "Trendyzima/blogger-and-GitHub-", digest: "a".repeat(64) };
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
const event = {
  schema_version: 1,
  event_id: eventId,
  event_type: "webhook.received",
  producer: "actions-rank",
  contract_version: "v1",
  source_commit: "a".repeat(40),
  occurred_at: "2026-12-27T06:00:00Z",
  correlation_id: "blueski-webhook:" + deliveryId,
  payload_ref: "blueski:webhook:main:" + deliveryId + ":push:" + metadata.digest,
};
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
  return JSON.stringify(value);
}
const digest = createHash("sha256").update(canonical(event)).digest("hex");

function makeAck(node, repository, overrides = {}) {
  return {
    schema_version: 1,
    event_id: eventId,
    event_digest: digest,
    node_id: node,
    repository,
    ack_status: "accepted",
    received_at: "2026-12-27T06:00:00Z",
    source_commit: event.source_commit,
    receiver_commit: "b".repeat(40),
    verifier_commit: "c".repeat(40),
    correlation_id: event.correlation_id,
    ...overrides,
  };
}


function fakeDb(row) {
  const statements = [];
  const prepare = (sql) => ({
    sql,
    bind(...args) {
      return {
        all: async () => ({ results: [row] }),
        run: async () => {
          statements.push({ sql, args });
          return { meta: { changes: 1 } };
        },
      };
    },
  });
  return {
    statements,
    prepare,
    batch: async (items) => {
      for (const item of items) statements.push({ sql: item.sql, args: [] });
      return [];
    },
  };
}
function row(status = "pending", attempts = 0, metadataOverride = metadata) {
  return { delivery_id: deliveryId, event_metadata: JSON.stringify(metadataOverride), status, attempts };
}
function jsonResponse(value) {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}

test("applies bounded inbox/outbox retention without deleting active work", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try {
    const db = fakeDb(row());
    await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    const sql = db.statements.map(x => x.sql).join("\n");
    assert.match(sql, /status IN \('pending','retry','dispatched','processing'\).*created_at<datetime\('now','-90 days'\)/s);
    assert.match(sql, /status IN \('acknowledged','ignored'\).*updated_at<datetime\('now','-30 days'\)/s);
    assert.match(sql, /status='dead_letter'.*updated_at<datetime\('now','-90 days'\)/s);
    assert.match(sql, /NOT EXISTS \(SELECT 1 FROM github_webhook_outbox/);
  } finally {
    globalThis.fetch = original;
  }
});

test("does not claim or dispatch work without the credential but still prunes expired metadata", async () => {
  let fetched = false;
  const original = globalThis.fetch;
  globalThis.fetch = async () => { fetched = true; return new Response(null, { status: 500 }); };
  try {
    const db = fakeDb(row());
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "" });
    assert.deepEqual(result, { claimed: 0, dispatched: 0, acknowledged: 0, pending: 0, deadLettered: 0 });
    assert.ok(db.statements.some(x => x.sql.includes("datetime('now','-90 days')")));
    assert.equal(db.statements.some(x => x.sql.includes("SET lease_until=datetime")), false);
    assert.equal(fetched, false);
  } finally {
    globalThis.fetch = original;
  }
});

test("dead-letters malformed event and delivery UUIDs before any external dispatch", async () => {
  const original = globalThis.fetch;
  let fetched = false;
  globalThis.fetch = async () => { fetched = true; return new Response(null, { status: 204 }); };
  try {
    const db = fakeDb(row("pending", 0, { ...metadata, eventId: "not-a-uuid" }));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.equal(result.deadLettered, 1);
    assert.equal(fetched, false);
    assert.ok(db.statements.some(x => x.sql.includes("status='dead_letter'") && x.sql.includes("invalid_event_identity")));
  } finally {
    globalThis.fetch = original;
  }
});

test("claims a pending row and dispatches the stable event identity to Actions Rank", async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(null, { status: 204 });
  };
  try {
    const db = fakeDb(row());
    const result = await processGitHubWebhookOutbox({
      DB: db,
      ACTIONS_RANK_DISPATCH_TOKEN: "test-token",
      GITHUB_WEBHOOK_CONTROLLED_TEST: "true",
    });
    assert.deepEqual(result, { claimed: 1, dispatched: 1, acknowledged: 0, pending: 0, deadLettered: 0 });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://api.github.com/repos/Trendyzima/actions-rank/dispatches");
    const payload = JSON.parse(requests[0].init.body);
    assert.equal(payload.event_type, "blueski-webhook-outbox");
    assert.equal(payload.client_payload.event_id, eventId);
    assert.equal(payload.client_payload.delivery_id, deliveryId);
    assert.equal(payload.client_payload.payload_sha256, metadata.digest);
    assert.equal(payload.client_payload.repository, metadata.repository);
    assert.equal(payload.client_payload.controlled_test, true);
    assert.ok(db.statements.some(x => x.sql.includes("status='dispatched'")));
  } finally {
    globalThis.fetch = original;
  }
});

test("routes installation-scoped events through the canonical gateway node", async () => {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(null, { status: 204 });
  };
  try {
    const installationMetadata = { ...metadata, eventName: "installation", repository: null };
    const db = fakeDb(row("pending", 0, installationMetadata));
    const result = await processGitHubWebhookOutbox({
      DB: db,
      ACTIONS_RANK_DISPATCH_TOKEN: "test-token",
      GITHUB_WEBHOOK_CONTROLLED_TEST: "true",
    });
    assert.equal(result.dispatched, 1);
    const payload = JSON.parse(requests[0].init.body);
    assert.equal(payload.client_payload.event_name, "installation");
    assert.equal(payload.client_payload.repository, "Trendyzima/blogger-and-GitHub-");
    assert.equal(payload.client_payload.payload_sha256, metadata.digest);
  } finally {
    globalThis.fetch = original;
  }
});

test("marks the outbox acknowledged only after ten independent matching receipts", async () => {
  const original = globalThis.fetch;
  const receipts = new Map(nodes.map(([node, repository]) => [
    repository,
    makeAck(node, repository),
  ]));
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes("/mesh/events/")) return jsonResponse(event);
    const match = value.match(/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/testagram-mesh-acknowledgments/);
    return match && receipts.has(match[1]) ? jsonResponse(receipts.get(match[1])) : new Response(null, { status: 404 });
  };
  try {
    const db = fakeDb(row("dispatched", 1));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.deepEqual(result, { claimed: 1, dispatched: 0, acknowledged: 1, pending: 0, deadLettered: 0 });
    assert.ok(db.statements.some(x => x.sql.includes("status='acknowledged'")));
  } finally {
    globalThis.fetch = original;
  }
});

test("keeps the delivery pending when even one repository receipt is missing", async () => {
  const original = globalThis.fetch;
  const receipts = new Map(nodes.slice(0, 9).map(([node, repository]) => [
    repository,
    makeAck(node, repository),
  ]));
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes("/mesh/events/")) return jsonResponse(event);
    const match = value.match(/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/testagram-mesh-acknowledgments/);
    return match && receipts.has(match[1]) ? jsonResponse(receipts.get(match[1])) : new Response(null, { status: 404 });
  };
  try {
    const db = fakeDb(row("dispatched", 1));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.deepEqual(result, { claimed: 1, dispatched: 0, acknowledged: 0, pending: 1, deadLettered: 0 });
    assert.ok(db.statements.some(x => x.sql.includes("attempts=attempts+1") && x.sql.includes("available_at")));
    assert.ok(!db.statements.some(x => x.sql.includes("status='acknowledged'")));
  } finally {
    globalThis.fetch = original;
  }
});

test("dead-letters a receipt whose digest or repository identity does not match", async () => {
  const original = globalThis.fetch;
  const receipts = new Map(nodes.map(([node, repository]) => [
    repository,
    makeAck(node, repository),
  ]));
  receipts.set("Trendyzima/communitynotes", makeAck("community-notes", "Trendyzima/communitynotes", { event_digest: "f".repeat(64) }));
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes("/mesh/events/")) return jsonResponse(event);
    const match = value.match(/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/testagram-mesh-acknowledgments/);
    return match && receipts.has(match[1]) ? jsonResponse(receipts.get(match[1])) : new Response(null, { status: 404 });
  };
  try {
    const db = fakeDb(row("dispatched", 1));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.deepEqual(result, { claimed: 1, dispatched: 0, acknowledged: 0, pending: 0, deadLettered: 1 });
    assert.ok(db.statements.some(x => x.sql.includes("status='dead_letter'") && x.sql.includes("mesh_receipt_conflict")));
  } finally {
    globalThis.fetch = original;
  }
});

test("dead-letters a ledger event whose source-node payload digest reference differs from the outbox", async () => {
  const original = globalThis.fetch;
  const altered = { ...event, payload_ref: "blueski:webhook:main:" + deliveryId + ":push:" + "f".repeat(64) };
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes("/mesh/events/")) return jsonResponse(altered);
    return new Response(null, { status: 404 });
  };
  try {
    const db = fakeDb(row("dispatched", 1));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.deepEqual(result, { claimed: 1, dispatched: 0, acknowledged: 0, pending: 0, deadLettered: 1 });
    assert.ok(db.statements.some(x => x.sql.includes("status='dead_letter'") && x.sql.includes("mesh_receipt_conflict")));
  } finally {
    globalThis.fetch = original;
  }
});

test("bounds missing-receipt reconciliation without expiring before scheduled receiver cycles", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 404 });
  try {
    const db = fakeDb(row("dispatched", 72));
    const result = await processGitHubWebhookOutbox({ DB: db, ACTIONS_RANK_DISPATCH_TOKEN: "test-token" });
    assert.deepEqual(result, { claimed: 1, dispatched: 0, acknowledged: 0, pending: 0, deadLettered: 1 });
    assert.ok(db.statements.some(x => x.sql.includes("status='dead_letter'") && x.sql.includes("mesh_event_or_receipts_timeout")));
  } finally {
    globalThis.fetch = original;
  }
});
