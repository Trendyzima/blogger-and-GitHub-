import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createAuthSessionId, createStatelessAuthToken, verifyStatelessAuthToken } from "../worker/auth-session.ts";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [authSession, emailAuth, worker, schema, migration, bloggerWebSub] = await Promise.all([
  read("worker/auth-session.ts"),
  read("worker/email-auth.ts"),
  read("worker/index.ts"),
  read("worker/schema.sql"),
  read("worker/migrations/20270101_auth_session_revocations.sql"),
  read("worker/blogger-websub.ts"),
]);

test("signed session credentials are typed, expiring and carry a shared session-family identifier", async () => {
  assert.match(authSession, /sid\?: string/);
  assert.match(authSession, /sid: claims\.sid \|\| randomId\(\)/);
  assert.match(authSession, /claims\.typ !== expectedType/);
  assert.match(authSession, /claims\.exp <= now/);
  assert.match(authSession, /deriveAppCryptoSecret\(env, "session-signing"\)/);
  const env = { APP_CRYPTO_SECRET: "test-only-root-secret-for-stateless-auth-contracts" };
  const now = 1_800_000_000;
  const sid = createAuthSessionId();
  const access = await createStatelessAuthToken(env, { typ: "access", sub: "usr_test", sid, iat: now, exp: now + 900 });
  const refresh = await createStatelessAuthToken(env, { typ: "refresh", sub: "usr_test", sid, iat: now, exp: now + 3600 });
  assert.equal((await verifyStatelessAuthToken(env, access, "access", now))?.sid, sid);
  assert.equal((await verifyStatelessAuthToken(env, refresh, "refresh", now))?.sid, sid);
  assert.equal(await verifyStatelessAuthToken(env, access, "refresh", now), null);
});

test("email sign-in creates durable web and mobile sessions rather than unrevocable stateless credentials", () => {
  const mobileStart = emailAuth.indexOf("async function issueMobileSession(");
  const webStart = emailAuth.indexOf("async function issueWebSession(", mobileStart);
  const signupStart = emailAuth.indexOf("async function handleSignup(", webStart);
  assert.ok(mobileStart >= 0 && webStart > mobileStart && signupStart > webStart);
  const mobile = emailAuth.slice(mobileStart, webStart);
  const web = emailAuth.slice(webStart, signupStart);
  assert.match(mobile, /INSERT INTO mobile_sessions/);
  assert.match(mobile, /INSERT INTO mobile_refresh_tokens/);
  assert.match(mobile, /session_mode: "durable"/);
  assert.match(web, /INSERT INTO sessions/);
  assert.match(web, /deriveAppCryptoSecret\(env, "session-signing"\)/);
  assert.match(web, /flixnet_session=/);
  assert.doesNotMatch(emailAuth, /createStatelessAuthToken/);
});

test("email login performs session persistence only after valid credentials and verified account state", () => {
  const start = emailAuth.indexOf("async function handleLogin(");
  const end = emailAuth.indexOf("export async function handleEmailAuthRequest", start);
  const login = emailAuth.slice(start, end);
  assert.ok(login.indexOf("if (row.status !== \"active\" || !row.email_verified)") < login.indexOf("issueMobileSession"));
  assert.ok(login.indexOf("if (row.status !== \"active\" || !row.email_verified)") < login.indexOf("issueWebSession"));
  assert.match(login, /issueMobileSession/);
  assert.match(login, /issueWebSession/);
});

test("stateless Google web sessions are checked against the shared revocation ledger", () => {
  const start = worker.indexOf("async function current(");
  const end = worker.indexOf("async function currentUserId(", start);
  const current = worker.slice(start, end);
  assert.match(current, /verifyStatelessAuthToken\(e,token,"access"\)/);
  assert.match(current, /verifyStatelessAuthToken\(e,raw,"web"\)/);
  assert.ok(current.includes("sr.revocation_key=? OR (sr.revocation_key="));
  assert.ok(current.includes("sr.revoked_at>=?"));
  assert.match(schema, /CREATE TABLE IF NOT EXISTS auth_session_revocations/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS auth_session_revocations/);
  assert.match(migration, /revocation_key TEXT PRIMARY KEY/);
});

test("all v2 identity helpers apply revocation checks before authorizing a member", () => {
  const start = worker.indexOf("async function currentUserId(");
  const end = worker.indexOf("const MOBILE_REDIRECT_URI", start);
  const helper = worker.slice(start, end);
  assert.match(helper, /current\(r,e\)/);
  assert.doesNotMatch(helper, /claims\?\.sub/);
});

test("mobile OAuth exchange issues durable sessions and never degrades to non-revocable bearer tokens", () => {
  const start = worker.indexOf("async function issueMobileSession(");
  const end = worker.indexOf("const COMMUNITY_PERMISSION_KEYS", start);
  const issue = worker.slice(start, end);
  assert.match(issue, /INSERT INTO mobile_sessions/);
  assert.match(issue, /INSERT INTO mobile_refresh_tokens/);
  assert.match(issue, /session_mode:"durable"/);
  assert.match(issue, /auth_session_store_unavailable/);
  assert.match(worker, /async function createMobileSessionResponse/);
  assert.match(worker, /createMobileSessionResponse\(e,claims\.sub\)/);
  assert.doesNotMatch(issue, /createStatelessAuthToken/);
});

test("stateless refresh rejects revoked families and rotates into a durable mobile session", () => {
  const start = worker.indexOf('if(p==="/api/mobile/auth/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/mobile/auth/logout"', start);
  const refresh = worker.slice(start, end);
  assert.match(refresh, /verifyStatelessAuthToken\(e,refreshToken,"refresh"/);
  assert.match(refresh, /isAuthSessionRevoked\(e,claims\)/);
  assert.match(refresh, /createMobileSessionResponse\(e,claims\.sub,claims\)/);
  assert.match(refresh, /createMobileSessionResponse\(e,claims\.sub\)/);
  assert.doesNotMatch(refresh, /createStatelessAuthToken/);
});

test("legacy stateless refresh migration commits durable session creation and family revocation atomically", () => {
  const start = worker.indexOf("async function issueMobileSession(");
  const end = worker.indexOf("async function createMobileSessionResponse(", start);
  const issue = worker.slice(start, end);
  assert.match(issue, /legacyClaims\?:\{sid\?:string;jti:string;exp:number\}/);
  assert.match(issue, /statements\.push\(e\.DB\.prepare\("INSERT INTO auth_session_revocations/);
  assert.match(issue, /await e\.DB\.batch\(statements\)/);
  assert.match(issue, /Math\.max\(legacyClaims\.exp,now\+30\*24\*60\*60\)/);
});

test("durable mobile refresh consumption, access replacement and successor insertion share one transaction", () => {
  const start = worker.indexOf('if(p==="\/api\/mobile\/auth\/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="\/api\/mobile\/auth\/logout"', start);
  const refresh = worker.slice(start, end);
  assert.match(refresh, /const rotation=await e\.DB\.batch\(\[/);
  assert.match(refresh, /UPDATE mobile_refresh_tokens SET consumed_at=/);
  assert.match(refresh, /UPDATE mobile_sessions SET access_token_hash=/);
  assert.match(refresh, /INSERT INTO mobile_refresh_tokens\(token_hash,session_id,expires_at,created_at,consumed_at,revoked_at\) SELECT/);
  assert.doesNotMatch(refresh, /const claimed=/);
});

test("web and mobile logout persist server-side revocation before returning success", () => {
  const webStart = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST")');
  const webEnd = worker.indexOf('if(p==="/api/me")', webStart);
  const web = worker.slice(webStart, webEnd);
  const mobileStart = worker.indexOf('if(p==="/api/mobile/auth/logout"');
  const mobileEnd = worker.indexOf('if(p==="/api/mobile/auth/session"', mobileStart);
  const mobile = worker.slice(mobileStart, mobileEnd);
  assert.match(web, /revokeAuthSession\(e,claims\.sub,claims\)/);
  assert.ok(web.includes("},503)"));
  assert.match(web, /status:204/);
  assert.match(mobile, /revokeAuthSessions\(e,me\.id,refreshClaims\?\[claims,refreshClaims\]:\[claims\]\)/);
  assert.match(worker, /await e\.DB\.batch\(\[\.\.\.unique\.entries\(\)\.map/);
  assert.match(mobile, /if\(!claims\.sid&&!refreshClaims\)return json\(\{error:/);
  assert.ok(mobile.includes("},503)"));
  assert.match(mobile, /status:204/);
  assert.match(worker, /async function isAuthSessionRevoked/);
  assert.match(worker, /async function revokeAuthSession/);
  assert.match(worker, /Math\.max\(claims\.exp,now\+30\*24\*60\*60\)/, "session-family revocations must outlive every short-lived refresh credential");
});

test("revocation ledger is bounded by token expiry and does not alter member or Blogger records", () => {
  assert.match(migration, /expires_at INTEGER NOT NULL/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS idx_auth_session_revocations_expiry/);
  assert.ok(worker.includes("DELETE FROM auth_session_revocations WHERE revocation_key IN (SELECT revocation_key FROM auth_session_revocations WHERE expires_at<=? ORDER BY expires_at LIMIT 25).bind(now)"));
  assert.ok(worker.includes(".bind(now).run().catch(()=>{})"));
  assert.equal(migration.split("\n").some(line => /^\s*(INSERT\s+INTO|UPDATE\s+|DELETE\s+FROM|DROP\s+)/i.test(line)), false);
});

test("email verification claims the canonical identity before activating its account", () => {
  const start = emailAuth.indexOf("async function handleVerify(");
  const end = emailAuth.indexOf("async function handleResend(", start);
  const verify = emailAuth.slice(start, end);
  const identityClaim = verify.indexOf("INSERT INTO testagram_email_identities");
  const userActivation = verify.indexOf("UPDATE users SET email_verified=1");
  const credentialActivation = verify.indexOf("UPDATE email_auth_credentials SET status='active'");
  assert.ok(identityClaim >= 0 && userActivation > identityClaim);
  assert.ok(identityClaim >= 0 && credentialActivation > identityClaim);
  assert.match(verify, /WHERE id=\? AND EXISTS\(SELECT 1 FROM testagram_email_identities WHERE email=\? COLLATE NOCASE AND user_id=\?\)/);
  assert.match(verify, /WHERE user_id=\? AND EXISTS\(SELECT 1 FROM testagram_email_identities WHERE email=\? COLLATE NOCASE AND user_id=\?\)/);
});

test("password reset invalidates every signed session for the account", () => {
  const start = emailAuth.indexOf("async function handleReset(");
  const end = emailAuth.indexOf("async function handleLogin(", start);
  const reset = emailAuth.slice(start, end);
  assert.match(reset, /INSERT INTO auth_session_revocations/);
  assert.match(reset, /"user:" \+ pending\.user_id/);
  assert.match(reset, /now \+ 30 \* 24 \* 60 \* 60/);
  assert.ok(worker.includes("sr.revocation_key='user:'||u.id AND sr.revoked_at>=?"));
});

test("both Blogger synchronization routes resolve the same canonical Testagram owner", () => {
  const directStart = worker.indexOf('if(p==="/api/blogs/sync"&&r.method==="POST"){');
  const directEnd = worker.indexOf('if(p==="/api/blogs/sync-status"', directStart);
  const direct = worker.slice(directStart, directEnd);
  assert.ok(directStart >= 0 && directEnd > directStart);
  assert.match(direct, /const me=await current\(r,e\)/);
  assert.match(direct, /WHERE user_id=\? AND blog_id<>\?/);
  assert.match(direct, /syncPublicCreatorContent\(e,me\.id,true\)/);

  const journalStart = worker.indexOf('if(command.operation==="blogger.blog.sync.v1"){');
  const journalEnd = worker.indexOf('const applied=await e.DB.prepare', journalStart);
  const journal = worker.slice(journalStart, journalEnd);
  assert.ok(journalStart >= 0 && journalEnd > journalStart);
  assert.match(journal, /command\.actor_id/);
  assert.match(journal, /google_identity_verified_at IS NOT NULL/);
  assert.match(journal, /WHERE cb\.user_id=\? AND cb\.blog_id=\?/);
  assert.match(journal, /syncPublicCreatorContent\(e,command\.actor_id,true,command\.blog_id,true,false\)/);
});

test("Blogger WebSub is only a signed wake-up and revalidates the member-owned blog", () => {
  assert.match(bloggerWebSub, /WHERE topic_url=\? AND user_id=\? AND blog_id=\?/);
  assert.match(bloggerWebSub, /signatureMatches\(signatureSecret, bytes, signature\)/);
  assert.match(bloggerWebSub, /row\.subscription_state !== "active"/);
  assert.match(bloggerWebSub, /notify\(row\.user_id, row\.blog_id\)/);
  assert.match(worker, /handleBloggerWebSubRequest\(r,e\.DB,e\.APP_CRYPTO_SECRET/);
  assert.match(worker, /syncPublicCreatorContent\(e,userId,false,blogId,true\)/);
});

test("email authentication rate limiting remains outside D1", () => {
  const start = emailAuth.indexOf("async function rateLimited(");
  const end = emailAuth.indexOf("async function issueMobileSession(", start);
  const limiter = emailAuth.slice(start, end);
  assert.match(limiter, /API_RATE_LIMITER/);
  assert.match(limiter, /localAuthRateLimited/);
  assert.doesNotMatch(limiter, /env\.DB|INSERT INTO rate_limits|SELECT hits FROM rate_limits/);
});

test("existing Google OAuth login remains separate from Blogger authorization and preserves account records", () => {
  const start = worker.indexOf("const id=googleUser?.id||passwordUser?.id||");
  const end = worker.indexOf('if(p==="\/auth\/youtube\/start"', start);
  assert.ok(start >= 0 && end > start);
  const callback = worker.slice(start, end);
  assert.match(callback, /if\(!existingUser\)\{/);
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"web"/);
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"mobile_code"/);
  assert.doesNotMatch(callback, /INSERT INTO users.*existingUser/);
});

test("stateless credentials enforce cryptographic purpose and hard expiry bounds at runtime", async () => {
  const env = { APP_CRYPTO_SECRET: "test-only-root-secret-for-stateless-auth-contracts" };
  const now = 1_800_000_000;
  const web = await createStatelessAuthToken(env, { typ: "web", sub: "usr_existing_test", iat: now, exp: now + 3600 });
  assert.equal((await verifyStatelessAuthToken(env, web, "web", now))?.sub, "usr_existing_test");
  assert.equal(await verifyStatelessAuthToken(env, web, "access", now), null);
  assert.equal(await verifyStatelessAuthToken(env, web, "web", now + 3600), null);
  const overlong = await createStatelessAuthToken(env, { typ: "web", sub: "usr_existing_test", iat: now, exp: now + 3601 });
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
  assert.match(limiter, /if\(edge\)/);
  assert.match(limiter, /const delta=windowSeconds===60\?/);
  assert.match(limiter, /edge\.limit\(\{key:await digest\(scope\+"\\|"\+subject\),delta\}\)/);
  assert.match(limiter, /return localAuthQuotaRateLimit\(scope,subject,limit,windowSeconds,now\)/);
  assert.doesNotMatch(limiter, /e\.DB|INSERT INTO rate_limits|SELECT hits FROM rate_limits/);
});
