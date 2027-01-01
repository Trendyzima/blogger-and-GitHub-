import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("worker/index.ts", "utf8");
const app = readFileSync("src/main.tsx", "utf8");
const routeStart = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST"){');
const routeEnd = worker.indexOf('if(p==="/api/me")', routeStart);
const route = worker.slice(routeStart, routeEnd);

test("web logout preserves the browser cookie for retry when D1 revocation writes are exhausted", () => {
  assert.ok(routeStart >= 0 && routeEnd > routeStart);
  const revoke = route.indexOf("revokeAuthSession(e,claims.sub,claims)");
  const deleteLegacy = route.indexOf("DELETE FROM sessions WHERE id_hash=?");
  const clearCookie = route.indexOf("flixnet_session=;");
  assert.ok(revoke >= 0 && clearCookie > revoke);
  assert.ok(deleteLegacy >= 0 && clearCookie > deleteLegacy);
  assert.ok(route.includes("},503)"));
  assert.ok(route.includes("Max-Age=0"));
  assert.ok(route.includes("return new Response(null,{status:204"));
  assert.doesNotMatch(route, /Always clear this browser's credential/);
});

test("web logout exposes a retry action after local private state is cleared", () => {
  assert.match(app, /\[logoutPending,setLogoutPending\]=React\.useState\(false\)/);
  assert.match(app, /setLogoutPending\(!serverRevoked\)/);
  assert.match(app, /setAccountOpen\(!serverRevoked\)/);
  assert.match(app, /logoutPending&&!accountUser/);
  assert.match(app, /Retry secure sign-out/);
  assert.match(app, /credentials:"include",cache:"no-store"/);
  assert.match(app, /revocationDeferred/);
  assert.match(app, /legacy server credential may remain valid until its stored expiry/);
});
