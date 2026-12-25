import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const worker = read("../worker/index.ts");
const migration = read("../worker/migrations/20261214_saved_searches.sql");
const schema = read("../worker/schema.sql");
const explore = read("../src/explore-studio.tsx");
const main = read("../src/main.tsx");
const deploy = read("../.github/workflows/deploy-worker.yml");

test("saved searches expose authenticated, rate-limited, owner-scoped Worker routes", () => {
  assert.match(worker, /p==="\/api\/saved-searches"&&r\.method==="GET"/);
  assert.match(worker, /p==="\/api\/saved-searches"&&r\.method==="POST"/);
  assert.match(worker, /p\.startsWith\("\/api\/saved-searches\/"\)&&r\.method==="DELETE"/);
  assert.match(worker, /DELETE FROM user_saved_searches WHERE id=\? AND user_id=\?/);
  assert.match(worker, /ON CONFLICT\(user_id,query_key\) DO UPDATE/);
  assert.match(worker, /saved-searches-write:/);
  assert.match(worker, /Sign in required/);
});

test("saved search storage is owner-bound, deduplicated and included in the canonical schema", () => {
  assert.match(migration, /user_id TEXT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(migration, /UNIQUE\(user_id, query_key\)/);
  assert.match(migration, /idx_user_saved_searches_user_updated/);
  assert.ok(schema.includes("CREATE TABLE IF NOT EXISTS user_saved_searches"));
});

test("Explore exposes saved search load, save, run and delete controls", () => {
  assert.match(explore, /fetch\(apiBase \+ "\/api\/saved-searches"/);
  assert.match(explore, /method: "POST"/);
  assert.match(explore, /method: "DELETE"/);
  assert.match(explore, /Save current search/);
  assert.match(explore, /setQuery\(item\.query\)/);
  assert.match(explore, /response\.status === 404/);
  assert.match(explore, /signedIn && savedSearchAvailable/);
  assert.match(explore, /!savedSearchAvailable/);
  assert.match(main, /<ExploreStudio apiBase=\{API_BASE\} signedIn=\{!!accountUser\}/);
});

test("D1 migration is gated behind explicit deployment inputs and verified", () => {
  assert.match(deploy, /Apply saved searches schema/);
  assert.match(deploy, /^on:\s*\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(deploy, /^\s+push:/m, "saved-search D1 migration must require an explicit manual dispatch");
  assert.ok(deploy.includes("Verify saved searches schema"));
  assert.match(deploy, /SELECT user_id,name,query,query_key FROM user_saved_searches LIMIT 0/);
});
