import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

test("service worker registration is deferred until after the page load event", () => {
  assert.match(index, /"serviceWorker" in navigator/);
  assert.match(index, /addEventListener\("load"/);
  assert.match(index, /requestIdleCallback\(register/);
  assert.match(index, /serviceWorker\.register\("\/sw\.js", \{ scope: "\/" \}\)/);
});

test("service worker install does not block on a homepage network fetch", () => {
  const install = worker.slice(worker.indexOf('addEventListener("install"'), worker.indexOf('addEventListener("activate"'));
  assert.match(install, /caches\.open\(SHELL_CACHE\)/);
  assert.doesNotMatch(install, /cache\.add\(/);
});

test("only same-origin fingerprinted build assets use cache-first caching", () => {
  assert.match(worker, /url\.origin === self\.location\.origin/);
  assert.match(worker, /url\.pathname\.startsWith\("\/assets\/"\)/);
  assert.match(worker, /HASHED_ASSET\.test\(url\.pathname\)/);
  assert.match(worker, /const cached = await cache\.match\(request\)/);
  assert.match(worker, /response\.type === "basic"/);
  assert.match(worker, /MAX_STATIC_ENTRIES/);
});

test("navigation remains network-first with an offline shell fallback", () => {
  assert.match(worker, /request\.mode !== ["']navigate["']/);
  assert.match(worker, /const response = await fetch\(request\)/);
  assert.match(worker, /await cache\.put\("\/", response\.clone\(\)\)/);
  assert.match(worker, /await caches\.match\("\/"\)/);
});

test("API, authenticated mutations and third-party media are outside the cache scope", () => {
  assert.match(worker, /if \(request\.method !== ["']GET["']\) return/);
  assert.match(worker, /if \(url\.origin !== self\.location\.origin\) return/);
  assert.match(worker, /url\.pathname\.startsWith\("\/assets\/"\)/);
  assert.match(worker, /if \(request\.mode !== ["']navigate["']\) return/);
});
