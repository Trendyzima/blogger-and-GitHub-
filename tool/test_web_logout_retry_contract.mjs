import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("worker/index.ts", "utf8");
const app = readFileSync("src/main.tsx", "utf8");
const routeStart = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST"){');
const routeEnd = worker.indexOf('if(p==="/api/me")', routeStart);
const route = worker.slice(routeStart, routeEnd);

test("web logout preserves the signed cookie when database revocation fails", () => {
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const revoke = route.indexOf('DELETE FROM sessions WHERE id_hash=?');
  const clearCookie = route.indexOf('flixnet_session=;');
  const failure = route.indexOf('status:503');
  assert.ok(revoke >= 0 && clearCookie > revoke && failure > revoke);
  assert.ok(route.indexOf('return new Response(JSON.stringify({error:') < clearCookie,
    "the 503 path must return before expiring the cookie so the member can retry");
  assert.match(route, /Keep the signed cookie when revocation fails/);
});

test("web logout exposes a retry action after local private state is cleared", () => {
  assert.match(app, /\[logoutPending,setLogoutPending\]=React\.useState\(false\)/);
  assert.match(app, /setLogoutPending\(!serverRevoked\)/);
  assert.match(app, /setAccountOpen\(!serverRevoked\)/);
  assert.match(app, /logoutPending&&!accountUser/);
  assert.match(app, /Retry secure sign-out/);
  assert.match(app, /credentials:"include",cache:"no-store"/);
});
