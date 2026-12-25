import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync(new URL("../src/social-desk.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261214_social_desk_layouts.sql", import.meta.url), "utf8");
const release = readFileSync(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("Social Desk layout is stored against the signed-in Testagram account in D1", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_social_desk_layouts/);
  assert.match(schema, /user_id TEXT PRIMARY KEY REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(schema, /version INTEGER NOT NULL DEFAULT 0 CHECK\(version>=0\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS user_social_desk_layouts/);
});

test("Worker layout API authenticates, bounds, validates and rate-limits layout changes", () => {
  assert.match(worker, /p==="\/api\/social-desk-layout"/);
  assert.match(worker, /const me=await current\(r,e\);\s*if\(!me\)return json\(\{error:"Sign in required"\},401\)/);
  assert.match(worker, /social-desk-layout-read/);
  assert.match(worker, /social-desk-layout-write/);
  assert.match(worker, /readBoundedRequestBody\(r,8\*1024\)/);
  assert.match(worker, /Workspace columns must have unique IDs and types/);
  assert.match(worker, /WHERE user_id=\? AND version=\?/);
  assert.match(worker, /return json\(\{conflict:true,columns:latestColumns,version:Number\(latest\?\.version\|\|0\)\},409\)/);
  assert.doesNotMatch(worker, /body\.userId|body\.user_id/);
});

test("Client syncs per account, preserves an offline cache and reconciles concurrent devices", () => {
  assert.match(app, /<SocialDesk accountKey=\{accountUser\?\.id\|\|"anonymous"\} apiBase=\{API_BASE\}/);
  assert.match(component, /\/api\/social-desk-layout/);
  assert.match(component, /credentials: "include"/);
  assert.match(component, /expectedVersion: version/);
  assert.match(component, /response\.status === 409/);
  assert.match(component, /mergeColumns\(base, current\.columns, remote\)/);
  assert.match(component, /localStorage\.setItem\(storageKey/);
  assert.match(component, /Retry sync/);
  assert.match(component, /Workspace synced/);
});

test("Production Worker release gates the additive migration and verifies the schema", () => {
  assert.match(release, /Apply Social Desk account workspace schema/);
  assert.match(release, /^on:\s*\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(release, /^\s+push:/m, "production D1 migrations must never run automatically on a push");
  assert.match(release, /20261214_social_desk_layouts\.sql/);
  assert.match(release, /Verify Social Desk account workspace schema\s+run: npx wrangler d1 execute flixnet-social --remote --command="SELECT user_id,columns_json,version FROM user_social_desk_layouts LIMIT 0"/);
  assert.match(release, /user_social_desk_layouts/);
  assert.ok(release.indexOf("Verify required runtime secrets without changing production credentials") < release.indexOf("Upgrade D1 for recursive social comment replies"), "runtime secrets must be verified before any production D1 mutation");
  assert.ok(release.indexOf("Audit existing Cloudflare Worker route ownership (read-only)") < release.indexOf("Upgrade D1 for recursive social comment replies"), "Cloudflare route inventory must run before production D1 mutations");
  assert.ok(release.indexOf("Require route inventory for audit-only mode") < release.indexOf("Upgrade D1 for recursive social comment replies"), "audit-only route verification must precede migration steps");
});

test("Dedicated Social Desk synchronization regression is part of CI and release preflight", () => {
  assert.match(packageJson.scripts["test:ui"], /test:social-desk-sync/);
  assert.match(release, /npm run test:social-desk-sync/);
});
