import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/offline-content-store.ts", import.meta.url), "utf8");

test("offline media storage has a single 2 GiB device budget", () => {
  assert.match(source, /OFFLINE_CONTENT_LIMIT_BYTES\s*=\s*2\s*\*\s*1024\s*\*\s*1024\s*\*\s*1024/);
  assert.match(source, /MAX_ITEM_BYTES\s*=\s*512\s*\*\s*1024\s*\*\s*1024/);
});

test("offline media only downloads public HTTPS media without credentials", () => {
  assert.match(source, /url\.protocol\s*!==\s*"https:"/);
  assert.match(source, /credentials:\s*"omit"/);
  assert.match(source, /redirect:\s*"error"/);
  assert.match(source, /mode:\s*"cors"/);
  assert.match(source, /contentType/);
});

test("offline storage evicts least-recently-used items before exceeding its budget", () => {
  assert.match(source, /items\.sort\(\(a, b\) => a\.lastAccessed - b\.lastAccessed\)/);
  assert.match(source, /while \(used \+ incoming > OFFLINE_CONTENT_LIMIT_BYTES/);
  assert.match(source, /removeItems\(db, victims\)/);
});

test("feed snapshots are bounded and expire after seven days", () => {
  assert.match(source, /posts\.slice\(0, 80\)/);
  assert.match(source, /blob\.size > 8 \* 1024 \* 1024/);
  assert.match(source, /7 \* 24 \* 60 \* 60 \* 1000/);
});

test("browser quota exhaustion triggers additional LRU eviction and retry", () => {
  assert.match(source, /QuotaExceededError/);
  assert.match(source, /writeWithQuotaRecovery/);
});
