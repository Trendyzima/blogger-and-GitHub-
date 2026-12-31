import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createStatelessAuthToken, verifyStatelessAuthToken } from "../worker/auth-session.ts";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

const [authSession, emailAuth, worker] = await Promise.all([
  read("worker/auth-session.ts"),
  read("worker/email-auth.ts"),
  read("worker/index.ts"),
]);

test("stateless authentication credentials are signed, typed, expiring and purpose-bound", () => {
  assert.match(authSession, /typ: StatelessAuthTokenType/);
  assert.match(authSession, /crypto\.subtle\.sign\("HMAC"/);
  assert.match(authSession, /claims\.typ !== expectedType/);
  assert.match(authSession, /claims\.exp <= now/);
  assert.match(authSession, /claims\.iat > now \+ 60/);
  assert.match(authSession, /deriveAppCryptoSecret\(env, "session-signing"\)/);
});

test("email login does not depend on D1 rate-limit or session writes after the daily write ceiling", () => {
  assert.match(emailAuth, /if \(isD1WriteCapacityError\(error\)\) return localAuthRateLimited/);
  assert.match(emailAuth, /session_mode: "stateless-degraded"/);
  assert.match(emailAuth, /createStatelessAuthToken\(env, \{ typ: "access"/);
  assert.match(emailAuth, /createStatelessAuthToken\(env, \{ typ: "refresh"/);
  assert.match(emailAuth, /if \(!isD1WriteCapacityError\(error\)\) throw error/);
});

test("existing Google web sign-in starts with a browser-bound PKCE cookie, not a D1 insert", () => {
  const start = worker.slice(worker.indexOf('if(p==="/auth/google/start")'), worker.indexOf('if(p==="/auth/blogger/start")'));
  assert.match(start, /flixnet_oauth=/);
  assert.match(start, /HttpOnly; Secure; SameSite=Lax/);
  assert.doesNotMatch(start, /google_oauth_transactions|\.run\(/);
});

test("existing Google accounts can sign in without account, identity, profile or session writes", () => {
  const start = worker.indexOf("const id=googleUser?.id||passwordUser?.id||");
  const end = worker.indexOf('if(p==="/auth/youtube/start"', start);
  assert.ok(start >= 0 && end > start);
  const callback = worker.slice(start, end);
  assert.match(callback, /if\(!existingUser\)\{/);
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"web"/);
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"mobile_code"/);
  assert.doesNotMatch(callback, /INSERT INTO sessions|INSERT INTO mobile_auth_codes|ensureTestagramProfile\(e,id\).*existingUser/);
});

test("stateless access tokens are validated through read-only user lookup", () => {
  const start = worker.indexOf("async function current(");
  const end = worker.indexOf("const MOBILE_REDIRECT_URI", start);
  const current = worker.slice(start, end);
  assert.match(current, /verifyStatelessAuthToken\(e,token,"access"\)/);
  assert.match(current, /verifyStatelessAuthToken\(e,raw,"web"\)/);
  assert.match(current, /FROM users u LEFT JOIN member_profile_branding/);
});

test("mobile OAuth exchange and refresh support signed short-lived credentials without D1 writes", () => {
  const exchangeStart = worker.indexOf('if(p==="/api/mobile/auth/exchange"');
  const refreshStart = worker.indexOf('if(p==="/api/mobile/auth/refresh"');
  const logoutStart = worker.indexOf('if(p==="/api/mobile/auth/logout"');
  const exchange = worker.slice(exchangeStart, refreshStart);
  const refresh = worker.slice(refreshStart, logoutStart);
  assert.match(exchange, /verifyStatelessAuthToken\(e,code,"mobile_code"/);
  assert.match(exchange, /claims\.challenge!==challenge/);
  assert.match(refresh, /verifyStatelessAuthToken\(e,refreshToken,"refresh"/);
  assert.match(refresh, /createStatelessAuthToken\(e,\{typ:"access"/);
  assert.match(refresh, /createStatelessAuthToken\(e,\{typ:"refresh"/);
});

test("web and mobile logout always clear local credentials when D1 revocation writes are exhausted", () => {
  const webStart = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST")');
  const webEnd = worker.indexOf('if(p==="/api/me")', webStart);
  const web = worker.slice(webStart, webEnd);
  const mobileStart = worker.indexOf('if(p==="/api/mobile/auth/logout"');
  const mobileEnd = worker.indexOf('if(p==="/api/mobile/auth/session"', mobileStart);
  const mobile = worker.slice(mobileStart, mobileEnd);
  assert.match(web, /Max-Age=0/);
  assert.match(web, /return new Response\(null,\{status:204/);
  assert.doesNotMatch(web, /status:503/);
  assert.match(mobile, /return new Response\(null,\{status:204/);
  assert.match(mobile, /Mobile logout local credentials cleared/);
});

test("stateless credentials enforce cryptographic purpose and hard expiry bounds at runtime", async () => {
  const env = { APP_CRYPTO_SECRET: "test-only-root-secret-for-stateless-auth-contracts" };
  const now = 1_800_000_000;
  const web = await createStatelessAuthToken(env, {
    typ: "web", sub: "usr_existing_test", iat: now, exp: now + 3600,
  });
  assert.equal((await verifyStatelessAuthToken(env, web, "web", now))?.sub, "usr_existing_test");
  assert.equal(await verifyStatelessAuthToken(env, web, "access", now), null);
  assert.equal(await verifyStatelessAuthToken(env, web, "web", now + 3600), null);

  const overlong = await createStatelessAuthToken(env, {
    typ: "web", sub: "usr_existing_test", iat: now, exp: now + 3601,
  });
  assert.equal(await verifyStatelessAuthToken(env, overlong, "web", now), null);

  const mobileCode = await createStatelessAuthToken(env, {
    typ: "mobile_code", sub: "usr_existing_test", iat: now, exp: now + 90,
    challenge: "a".repeat(43), redirect_uri: "testagram://oauth/callback",
  });
  assert.equal((await verifyStatelessAuthToken(env, mobileCode, "mobile_code", now))?.typ, "mobile_code");
  assert.equal(await verifyStatelessAuthToken(env, mobileCode, "mobile_code", now + 90), null);
});

test("short-window rate limiting uses existing edge bindings instead of writing D1 per request", () => {
  const start = worker.indexOf("async function rateLimited(");
  const end = worker.indexOf("async function ", start + 20);
  const limiter = worker.slice(start, end);
  assert.match(limiter, /scope\.startsWith\("federation"\)\?e\.FEDERATION_RATE_LIMITER:scope\.startsWith\("blogger:"\)\?e\.BLOGGER_RATE_LIMITER:e\.API_RATE_LIMITER/);
  assert.match(limiter, /if\(edge&&windowSeconds===60\)/);
  assert.match(limiter, /edge\.limit\(\{key:await digest\(scope\+"\\|"\+subject\),delta\}\)/);
  assert.match(limiter, /return localAuthQuotaRateLimit\(scope,subject,limit,windowSeconds,now\)/);
  assert.match(limiter, /INSERT INTO rate_limits/);
  assert.ok(limiter.indexOf("if(edge&&windowSeconds===60)") < limiter.indexOf("INSERT INTO rate_limits"),
    "D1 persistence is reserved for longer-window controls, not every ordinary request");
});
