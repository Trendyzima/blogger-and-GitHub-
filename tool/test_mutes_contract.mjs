import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

const muteStart = worker.indexOf('if(p==="/api/mutes"&&r.method==="GET")');
const muteEnd = worker.indexOf('if(p==="/api/polls"&&r.method==="GET")', muteStart);
assert.ok(muteStart >= 0 && muteEnd > muteStart, "Main mute routes must remain grouped and testable");
const muteRoutes = worker.slice(muteStart, muteEnd);

test("mute preference reads are requester-scoped and bounded", () => {
  assert.match(muteRoutes, /WHERE mu\\.user_id=\\? ORDER BY mu\\.created_at DESC LIMIT 500/);
  assert.match(muteRoutes, /WHERE user_id=\\? ORDER BY created_at DESC LIMIT 100/);
  assert.match(muteRoutes, /return json\\(\\{users:users\\.results\\|\\|\\[\\],keywords:keywords\\.results\\|\\|\\[\\]\\}\\)/);
});

test("member mute mutations enforce bounded JSON, self-mute rejection and existing targets", () => {
  assert.match(muteRoutes, /declaredBytes>2048/);
  assert.match(muteRoutes, /new TextEncoder\\(\\)\\.encode\\(raw\\)\\.byteLength>2048/);
  assert.match(muteRoutes, /Choose another valid Testagram member/);
  assert.match(muteRoutes, /SELECT id FROM users WHERE id=\\?/);
  assert.match(muteRoutes, /You can mute up to 500 members/);
  assert.match(muteRoutes, /INSERT OR IGNORE INTO muted_users\\(user_id,muted_user_id\\) SELECT/);
  assert.match(muteRoutes, /SELECT COUNT\\(\\*\\) FROM muted_users WHERE user_id=\\?\\)<500/);
});

test("keyword mute mutations normalize input, enforce byte bounds and atomically cap at 100", () => {
  assert.match(muteRoutes, /keyword=typeof b\\.keyword==="string"\\?b\\.keyword\\.trim\\(\\)\\.toLowerCase\\(\\):""/);
  assert.match(muteRoutes, /keyword\\.length<2\\|\\|keyword\\.length>80/);
  assert.match(muteRoutes, /declaredBytes>2048/);
  assert.match(muteRoutes, /INSERT OR IGNORE INTO muted_keywords\\(user_id,keyword\\) SELECT/);
  assert.match(muteRoutes, /SELECT COUNT\\(\\*\\) FROM muted_keywords WHERE user_id=\\?\\)<100/);
  assert.match(muteRoutes, /You can mute up to 100 keywords/);
});

test("mute preferences preserve member and keyword ownership constraints in D1", () => {
  assert.match(schema, /PRIMARY KEY\\(user_id,muted_user_id\\)/);
  assert.match(schema, /CHECK\\(user_id<>muted_user_id\\)/);
  assert.match(schema, /PRIMARY KEY\\(user_id,keyword\\)/);
  assert.match(schema, /CHECK\\(length\\(keyword\\)>=2 AND length\\(keyword\\)<=80\\)/);
});

test("mute contract test is part of the normal UI contract suite", () => {
  assert.equal(packageJson.scripts["test:mutes"], "node --test tool/test_mutes_contract.mjs");
  assert.match(packageJson.scripts["test:ui"], /npm run test:mutes/);
});
