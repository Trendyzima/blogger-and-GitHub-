import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function projectCapacity({
  dau = 100_000,
  apiRequestsPerDau = 12,
  workerRoutedFraction = 1.0,
  d1WritesPerDau = 0.4,
  d1RowsReadPerDau = 25,
  backgroundWorkerRequests = 0,
  backgroundD1Writes = 0,
  backgroundD1RowsRead = 0,
  operatingFraction = 0.7,
} = {}) {
  for (const [name, value] of Object.entries({
    dau, apiRequestsPerDau, d1WritesPerDau, d1RowsReadPerDau,
    backgroundWorkerRequests, backgroundD1Writes, backgroundD1RowsRead,
    operatingFraction, workerRoutedFraction,
  })) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(name + "_must_be_nonnegative");
  }
  if (workerRoutedFraction > 1 || operatingFraction <= 0 || operatingFraction > 1) {
    throw new RangeError("fraction_out_of_range");
  }
  const limits = { workerRequests: 100_000, d1RowsWritten: 100_000, d1RowsRead: 5_000_000 };
  const budgets = Object.fromEntries(Object.entries(limits).map(([key, value]) => [key, Math.floor(value * operatingFraction)]));
  const usage = {
    workerRequests: Math.ceil(dau * apiRequestsPerDau * workerRoutedFraction) + backgroundWorkerRequests,
    d1RowsWritten: Math.ceil(dau * d1WritesPerDau) + backgroundD1Writes,
    d1RowsRead: Math.ceil(dau * d1RowsReadPerDau) + backgroundD1RowsRead,
  };
  const headroom = Object.fromEntries(Object.keys(limits).map(key => [key, budgets[key] - usage[key]]));
  const requiredWorkerBypassFraction = apiRequestsPerDau > 0
    ? Math.max(0, 1 - Math.max(0, budgets.workerRequests - backgroundWorkerRequests) / (dau * apiRequestsPerDau))
    : 0;
  return {
    dau, limits, budgets, usage, headroom, requiredWorkerBypassFraction,
    withinOperatingBudget: Object.keys(limits).every(key => usage[key] <= budgets[key]),
  };
}

test("hypothetical 95% verified non-Worker bypass fits the planning arithmetic", () => {
  const result = projectCapacity({ workerRoutedFraction: 0.05 });
  assert.equal(result.usage.workerRequests, 60_000);
  assert.equal(result.usage.d1RowsWritten, 40_000);
  assert.equal(result.usage.d1RowsRead, 2_500_000);
  assert.equal(result.withinOperatingBudget, true);
  assert.ok(result.requiredWorkerBypassFraction > 0.94);
});

test("current API routing exceeds the Free request budget at 100K DAU and 12 requests per person", () => {
  const result = projectCapacity();
  assert.equal(result.usage.workerRequests, 1_200_000);
  assert.equal(result.requiredWorkerBypassFraction, 0.9416666666666667);
  assert.equal(result.withinOperatingBudget, false);
});

test("Worker Cache hits remain Worker requests and cannot be counted as a free bypass", () => {
  const result = projectCapacity({ workerRoutedFraction: 1 });
  assert.equal(result.usage.workerRequests, 1_200_000);
  assert.equal(result.withinOperatingBudget, false);
});

test("90% edge bypass is insufficient for 100K DAU at 12 API actions per person", () => {
  const result = projectCapacity({ workerRoutedFraction: 0.10 });
  assert.equal(result.usage.workerRequests, 120_000);
  assert.equal(result.withinOperatingBudget, false);
});

test("one D1 row write per DAU exhausts the full daily allowance before background work", () => {
  const result = projectCapacity({ d1WritesPerDau: 1 });
  assert.equal(result.usage.d1RowsWritten, 100_000);
  assert.equal(result.withinOperatingBudget, false);
});

test("the model rejects invalid fractions and negative traffic", () => {
  assert.throws(() => projectCapacity({ workerRoutedFraction: 1.1 }), /fraction_out_of_range/);
  assert.throws(() => projectCapacity({ dau: -1 }), /dau_must_be_nonnegative/);
});

export function evaluateCapacityEvidence(evidence) {
  const failures = [];
  if (!evidence || evidence.environment !== "isolated-staging") failures.push("isolated_staging_required");
  if (!evidence?.buildSha || !/^[0-9a-f]{40}$/i.test(evidence.buildSha)) failures.push("immutable_build_sha_required");
  if (!Number.isFinite(evidence?.durationSeconds) || evidence.durationSeconds < 86_400) failures.push("24_hour_sustained_run_required");
  if (!Number.isFinite(evidence?.peakConcurrentSessions) || evidence.peakConcurrentSessions < 5_000) failures.push("5000_peak_concurrent_sessions_required");
  const m = evidence?.measurements || {};
  if (!Number.isFinite(m.authenticatedSessions) || m.authenticatedSessions < 5_000) failures.push("5000_unique_authenticated_staging_sessions_required");
  for (const key of [
    "apiRequests", "workerInvocations", "workerCacheApiHits",
    "d1RowsRead", "d1RowsWritten", "eligiblePublicEdgeHits", "eligiblePublicEdgeMisses",
    "mediaBytes", "bloggerRequests", "p95LatencyMs", "p99LatencyMs",
    "errorRate",
  ]) {
    if (!Number.isFinite(m[key]) || m[key] < 0) failures.push("measurement_missing:" + key);
  }
  if (Number.isFinite(m.apiRequests) && Number.isFinite(m.workerInvocations)) {
    if (m.workerInvocations > m.apiRequests) failures.push("worker_invocations_exceed_requests");
    if (m.workerInvocations > 70_000) failures.push("worker_request_operating_budget_exceeded");
    // Worker Cache API hits are reported separately and never subtracted from invocations.
    if (m.workerCacheApiHits > m.workerInvocations) failures.push("worker_cache_hits_exceed_worker_invocations");
  }
  const sharedTotal = Number(m.eligiblePublicEdgeHits) + Number(m.eligiblePublicEdgeMisses);
  if (sharedTotal <= 0) failures.push("eligible_public_edge_traffic_missing");
  else if (m.eligiblePublicEdgeHits / sharedTotal < 0.95) failures.push("shared_edge_hit_ratio_below_95_percent");
  if (m.d1RowsWritten > 70_000) failures.push("d1_write_operating_budget_exceeded");
  if (m.d1RowsRead > 3_500_000) failures.push("d1_read_operating_budget_exceeded");
  if (m.p95LatencyMs > 1_000 || m.p99LatencyMs > 2_500) failures.push("latency_acceptance_exceeded");
  if (m.errorRate > 0.01) failures.push("error_rate_above_1_percent");
  return { certified: failures.length === 0, failures };
}

test("capacity cannot be certified from the quota calculator or absent measurements", () => {
  const result = evaluateCapacityEvidence(null);
  assert.equal(result.certified, false);
  assert.ok(result.failures.includes("isolated_staging_required"));
  assert.ok(result.failures.includes("24_hour_sustained_run_required"));
  assert.ok(result.failures.includes("5000_peak_concurrent_sessions_required"));
  assert.ok(result.failures.includes("5000_unique_authenticated_staging_sessions_required"));
});

test("capacity evidence gate rejects a short run and fewer than 5000 concurrent sessions", () => {
  const result = evaluateCapacityEvidence({
    environment: "isolated-staging",
    buildSha: "a".repeat(40),
    durationSeconds: 86_399,
    peakConcurrentSessions: 4_999,
    measurements: {},
  });
  assert.ok(result.failures.includes("24_hour_sustained_run_required"));
  assert.ok(result.failures.includes("5000_peak_concurrent_sessions_required"));
});

test("Worker Cache API hits remain Worker invocations and are not counted as edge bypass", () => {
  const result = evaluateCapacityEvidence({
    environment: "isolated-staging",
    buildSha: "a".repeat(40),
    durationSeconds: 86_400,
    peakConcurrentSessions: 5_000,
    measurements: {
      apiRequests: 100_000,
      authenticatedSessions: 5_000,
      workerInvocations: 52_500,
      workerCacheApiHits: 50_000,
      d1RowsRead: 1_000_000,
      d1RowsWritten: 10_000,
      eligiblePublicEdgeHits: 47_500,
      eligiblePublicEdgeMisses: 2_500,
      mediaBytes: 1_000_000,
      bloggerRequests: 100,
      p95LatencyMs: 100,
      p99LatencyMs: 200,
      errorRate: 0,
    },
  });
  assert.equal(result.certified, true);
  assert.equal(result.failures.length, 0);
});

const soakRunner = readFileSync(new URL("./run_capacity_soak.mjs", import.meta.url), "utf8");
test("capacity soak runner is staging-only and emits auditable measurements", () => {
  assert.match(soakRunner, /BLUESKI_CAPACITY_CONFIRM_STAGING/);
  assert.match(soakRunner, /BLUESKI_CAPACITY_ALLOWED_HOSTS/);
  assert.match(soakRunner, /BLUESKI_CAPACITY_SESSION_TOKENS_JSON/);
  assert.match(soakRunner, /unique opaque staging-session tokens/);
  assert.match(soakRunner, /authenticatedSessions: sessions/);
  assert.match(soakRunner, /productionHosts\.has\(base\.hostname\)/);
  assert.match(soakRunner, /Target hostname must visibly identify an isolated staging/);
  assert.match(soakRunner, /positiveInteger\("BLUESKI_CAPACITY_SESSIONS", 5000\)/);
  assert.match(soakRunner, /positiveInteger\("BLUESKI_CAPACITY_DURATION_SECONDS", 86400\)/);
  assert.match(soakRunner, /x-blueski-worker-execution-id/);
  assert.match(soakRunner, /BLUESKI_CAPACITY_EXTERNAL_METRICS_JSON/);
  assert.match(soakRunner, /fs\.writeFileSync\(outputPath/);
});
