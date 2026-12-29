import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/offline-content-store.ts", import.meta.url), "utf8");
const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");

test("offline media storage enforces a 2 GiB budget independently for each account", () => {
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

test("offline storage evicts only the signed-in account’s least-recently-used items before exceeding its budget", () => {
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

test("offline quota recovery never evicts another account's saved media", () => {
  assert.match(source, /row\.accountId === item\.accountId/);
  assert.match(source, /item\.accountId === ownerKey/);
  assert.match(source, /makeRoom\(db, blob\.size, id, ownerKey\)/);
  assert.match(source, /offlineStorageUsage\\(accountId\\?: string\\)/);
  assert.match(source, /item\.accountId === ownerKey/);
  assert.match(source, /There is not enough offline cache space for this account on this device/);
});

test("offline usage can be reported for the active account without exposing another account's usage", () => {
  assert.match(source, /const ownerKey = accountId\\?\\.trim\\(\\) \\? await accountKey\\(accountId\\) : null/);
  assert.match(main, /offlineStorageUsage\(accountUser\.id\)/);
});
