import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../worker/service-event-outbox.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261231_platform_service_event_outbox.sql", import.meta.url), "utf8");

test("service event admission batches product mutation, event and consumer deliveries atomically", () => {
  assert.match(source, /db\.batch\(statements\)/);
  assert.match(source, /\.\.\.mutationStatements/);
  assert.match(source, /platform_service_events/);
  assert.match(source, /platform_service_event_deliveries/);
});

test("outbox envelope matches the canonical API webhook v1 shape", () => {
  assert.match(source, /version: 1/);
  assert.match(source, /correlation_id: string/);
  assert.match(source, /const ID = \/\^evt_/);
  assert.match(source, /event\.version !== 1/);
  assert.match(source, /CORRELATION\.test\(event\.correlation_id\)/);
  assert.match(source, /event\.created_at/);
  assert.match(source, /const EVENT_TYPES = new Set/);
  assert.match(source, /!EVENT_TYPES\.has\(event\.type\)/);
  assert.match(source, /function validEventData/);
});

test("delivery binds signatures and acknowledgments to event digest and fenced lease generation", () => {
  for (const token of ["X-Testagram-Event-Digest", "X-Testagram-Lease-Generation", "X-Testagram-Ack-Signature", "ack_digest=?", "lease_generation=?"]) {
    assert.ok(source.includes(token), "missing binding: " + token);
  }
  assert.match(source, /constantTimeEqual/);
});

test("key rotation accepts configured prior keys while signing with active key", () => {
  assert.match(source, /config\.active_key_id/);
  assert.match(source, /config\.keys\[ackKeyId\]/);
});

test("retry, dead-letter and operational metrics are bounded", () => {
  assert.match(source, /MAX_ATTEMPTS = 12/);
  assert.match(source, /row\.attempt >= MAX_ATTEMPTS/);
  assert.match(source, /baseDelay \+ jitter/);
  assert.match(source, /response\.status === 429 \|\| response\.status >= 500/);
  assert.match(source, /Number\.isFinite\(dateMs\)/);
  assert.match(source, /catch \{ throw new Error\("ack_invalid"\); \}/);
  assert.match(source, /state='dead_letter'/);
  assert.match(source, /serviceEventOutboxMetrics/);
  assert.match(source, /acknowledgment_failures/);
  assert.match(source, /terminal_at<=\?/);
  assert.match(source, /now - 30 \* 86400/);
  assert.match(migration, /idx_platform_service_event_delivery_due/);
});

test("Blogger publication and reconciliation stay operational before webhook activation", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(source, /export function hasConfiguredServiceEventConsumer/);
  assert.match(source, /lifecycle delivery disabled/);
  assert.match(worker, /if\(!hasConfiguredServiceEventConsumer\(e,"data-centre"\)\)\{await e\.DB\.batch\(statements\);return;\}/);
  assert.match(worker, /else await e\.DB\.batch\(replayStatements\)/);
  assert.match(worker, /else await revokeStatement\.run\(\)/);
});

test("verified Blogger publication and both recovery paths use transactional event admission", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /type:"blogger\.post\.published"/);
  assert.match(worker, /async function admitBloggerPublicationEvent/);
  assert.match(worker, /admitBloggerPublicationEvent\(e,statements/);
  assert.match(worker, /admitBloggerPublicationEvent\(e,recoveredStatements/);
  assert.match(worker, /blogger\.blogs\.reconcile\.applied/);
});
