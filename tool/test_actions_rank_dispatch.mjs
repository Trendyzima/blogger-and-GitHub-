import assert from "node:assert/strict";
import { dispatchActionsRankSignal } from "../worker/actions-rank.ts";

const originalFetch = globalThis.fetch;
let captured;
globalThis.fetch = async (url, init) => {
  captured = { url: String(url), init, payload: JSON.parse(String(init?.body || "{}")) };
  return new Response(null, { status: 204 });
};
try {
  await dispatchActionsRankSignal("test-token", {
    signalId: "gemini-topics-123",
    occurredAt: "2026-12-16T10:00:00.000Z",
    candidateCount: 12,
    annotatedCount: 10,
    model: "gemini-flash-latest",
  });
  assert.equal(captured.url, "https://api.github.com/repos/Trendyzima/actions-rank/dispatches");
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.payload.event_type, "feed-impulse");
  assert.deepEqual(captured.payload.client_payload, {
    signal_id: "gemini-topics-123",
    signal_type: "ai_topic_batch",
    occurred_at: "2026-12-16T10:00:00.000Z",
    source: "gemini-feed-topics",
    candidate_count: 12,
    annotated_count: 10,
    model: "gemini-flash-latest",
  });
  assert.doesNotMatch(String(captured.init.body), /member|email|post text|topic names|private/i);
  await assert.rejects(() => dispatchActionsRankSignal("test-token", {
    signalId: "bad", occurredAt: "not-a-date", candidateCount: 1, annotatedCount: 1, model: "gemini-flash-latest",
  }), /timestamp/);
  await assert.rejects(() => dispatchActionsRankSignal("test-token", {
    signalId: "bad", occurredAt: "2026-12-16T10:00:00.000Z", candidateCount: 19, annotatedCount: 1, model: "gemini-flash-latest",
  }), /candidate count/);
  globalThis.fetch = async () => new Response(null, { status: 403 });
  await assert.rejects(() => dispatchActionsRankSignal("test-token", {
    signalId: "gemini-topics-124", occurredAt: "2026-12-16T10:00:00.000Z", candidateCount: 1, annotatedCount: 1, model: "gemini-flash-latest",
  }), /HTTP 403/);
  console.log("Actions Rank dispatch privacy, payload and failure handling tests passed.");
} finally {
  globalThis.fetch = originalFetch;
}