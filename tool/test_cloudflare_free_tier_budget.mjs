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
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.ok(wrangler.includes('crons = ["*/5 * * * *"]'));
  const videoRouteStart = worker.indexOf('if(p==="/api/public/videos"');
  const videoRouteEnd = worker.indexOf('if(p==="/api/public/topics"', videoRouteStart);
  const videoRoute = worker.slice(videoRouteStart, videoRouteEnd);
  assert.ok(videoRoute.includes('"cache-control":"no-store"') && videoRoute.includes('"cloudflare-cdn-cache-control":"no-store"'), "mutable Reels inventory must bypass edge caching so background video indexing is visible promptly");
  assert.ok(worker.includes("blogger_post_owners.blogger_post_id IS NOT excluded.blogger_post_id OR blogger_post_owners.title IS NOT excluded.title"));
  assert.ok(worker.includes('"cache-control":"public, max-age=300, stale-while-revalidate=600","cloudflare-cdn-cache-control":"public, max-age=300, stale-while-revalidate=600"'));
  assert.ok(app.includes("window.setInterval(()=>void reconcile(),30000)"));
  assert.ok(app.includes("Math.floor(Date.now()/600000)"));
  assert.ok(app.includes("window.setInterval(syncVisibleMixWindow,60000)"));
  assert.ok(app.includes("Date.now()-lastRefresh<590000"));
  assert.ok(app.includes("window.setInterval(()=>void refreshVideoInventory(),60000)"));
  assert.ok(app.includes("void load()},300000)"));
  assert.ok(app.includes("},30000);return()=>window.clearTimeout(timer)},[accountUser?.id,accountUser?.location,feedLearningReadyUser,notInterestedIds,preferredMedia,feedExposureVersion])"));
  assert.ok(!app.includes("window.setInterval(()=>void reconcile(),10000)"));
});
