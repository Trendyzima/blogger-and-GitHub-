import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("Worker and active-client polling stay on the low-traffic cadence", () => {
  const wrangler = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  assert.match(wrangler, /crons\\s*=\\s*\\["\\*\\/5 \\* \\* \\* \\*\\"]/);
  assert.match(app, /setInterval\\(\\(\\)=>void reconcile\\(\\),30000\\)/);
  assert.match(app, /Math\\.floor\\(Date\\.now\\(\\)\\/600000\\)/);
  assert.match(app, /setInterval\\(syncVisibleMixWindow,60000\\)/);
  assert.match(app, /Date\\.now\\(\\)-lastRefresh<590000/);
  assert.match(app, /setInterval\\(\\(\\)=>void refreshVideoInventory\\(\\),60000\\)/);
  assert.match(app, /void load\\(\\)},300000\\)/);
  assert.match(app, /},30000\\);return\\(\\)=>window\\.clearTimeout\\(timer\\)\\},\\[accountUser\\?\\.id,accountUser\\?\\.location,feedLearningReadyUser,notInterestedIds,preferredMedia,feedExposureVersion\\]\\)/);
  assert.doesNotMatch(app, /setInterval\\(\\(\\)=>void reconcile\\(\\),10000\\)/);
});
