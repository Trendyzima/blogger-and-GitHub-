import test from "node:test";
import assert from "node:assert/strict";
import { isDailyMaintenanceWindow } from "../worker/schedule-budget.ts";

test("daily retention sweep runs at midnight UTC", () => {
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 0, 0)), true);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 0, 5)), false);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 12, 0)), false);
  assert.equal(isDailyMaintenanceWindow(Date.UTC(2026, 11, 15, 23, 55)), false);
});

test("invalid scheduled timestamps never trigger destructive maintenance", () => {
  assert.equal(isDailyMaintenanceWindow(0), false);
  assert.equal(isDailyMaintenanceWindow(-1), false);
  assert.equal(isDailyMaintenanceWindow(Number.NaN), false);
  assert.equal(isDailyMaintenanceWindow(Number.POSITIVE_INFINITY), false);
});
