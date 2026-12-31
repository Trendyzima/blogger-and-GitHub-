import test from "node:test";
import assert from "node:assert/strict";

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
