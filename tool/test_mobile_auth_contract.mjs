import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isD1DailyRowReadLimitError, oauthD1ReadQuotaFallback } from "../worker/rate-limit-fallback.ts";

const [worker,schema,migration,bloggerMigration,workflow,packageManifest,frontend,notificationCenter,styles,authPanel] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261216_mobile_auth.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261218_mobile_blogger_oauth_transactions.sql", import.meta.url), "utf8"),
  readFile(new URL("../.github/workflows/deploy-worker.yml", import.meta.url), "utf8"),
  readFile(new URL("../package.json", import.meta.url), "utf8"),
  readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/notification-center.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/style.css", import.meta.url), "utf8"),
  readFile(new URL("../src/auth-panel.tsx", import.meta.url), "utf8"),
]);

test("mobile OAuth uses the single registered application redirect and PKCE", () => {
  assert.match(worker, /MOBILE_REDIRECT_URI="testagram:\/\/oauth\/callback"/);
  assert.match(worker, /p==="\/auth\/google\/mobile\/start"/);
  assert.match(worker, /code_challenge_method:"S256"/);
  assert.match(worker, /code_challenge/);
  assert.match(worker, /mobileState!==state/);
});


test("OAuth D1 read-quota fallback applies a bounded edge throttle and leaves other failures fail-closed", async () => {
  const quotaError = new Error("D1's free tier daily row read limit has been exceeded");
  assert.equal(isD1DailyRowReadLimitError(quotaError), true);
  assert.equal(isD1DailyRowReadLimitError(new Error("D1_ERROR: 7500 daily row read limit")), true);
  assert.equal(isD1DailyRowReadLimitError(new Error("D1_ERROR: database is locked")), false);

  const calls = [];
  const allowed = await oauthD1ReadQuotaFallback({
    scope: "oauth-start", error: quotaError, subject: "test-subject", now: 240000,
    limiter: { limit: async (input) => { calls.push(input); return { success: true }; } },
    digest: async (value) => value,
  });
  assert.equal(allowed, false, "successful edge limit admission should allow the OAuth start");
  assert.deepEqual(calls, [{ key: "oauth-start:d1-read-quota|test-subject|2000", delta: 90 }]);

  const denied = await oauthD1ReadQuotaFallback({
    scope: "oauth-start", error: quotaError, subject: "test-subject", now: 240000,
    limiter: { limit: async () => ({ success: false }) }, digest: async (value) => value,
  });
  assert.equal(denied, true, "edge limiter rejection must throttle the OAuth start");

  assert.equal(await oauthD1ReadQuotaFallback({
    scope: "oauth-callback", error: quotaError, subject: "test-subject", now: 240000,
    limiter: { limit: async () => ({ success: true }) }, digest: async (value) => value,
  }), null, "non-start OAuth scopes must not use the fallback");
  assert.equal(await oauthD1ReadQuotaFallback({
    scope: "oauth-start", error: new Error("database is locked"), subject: "test-subject", now: 240000,
    limiter: { limit: async () => ({ success: true }) }, digest: async (value) => value,
  }), null, "unrelated D1 failures must remain fail-closed");
  assert.match(worker, /oauthD1ReadQuotaFallback/);
});

test("Google sign-in remains safely throttled when D1 daily row reads are exhausted", async () => {
  const fallbackModule = await readFile(new URL("../worker/rate-limit-fallback.ts", import.meta.url), "utf8");
  assert.match(fallbackModule, /function isD1DailyRowReadLimitError/);
  assert.match(worker, /oauthD1ReadQuotaFallback/);
  assert.match(fallbackModule, /oauth-start:d1-read-quota/);
  assert.match(fallbackModule, /delta: 90/);
  assert.ok(fallbackModule.includes("Math.floor(input.now / 120)"));
  assert.match(worker, /d1_daily_row_read_limit/);
});

test("mobile OAuth codes are short-lived and PKCE-bound; durable codes remain one-time", () => {
  assert.ok(worker.includes('createStatelessAuthToken(e,{typ:"mobile_code"'));
  assert.ok(worker.includes('verifyStatelessAuthToken(e,code,"mobile_code"'));
  assert.ok(worker.includes('claims.redirect_uri!==redirectUri'));
  assert.ok(worker.includes('claims.challenge!==challenge'));
  assert.ok(worker.includes('now+90'));
  assert.ok(worker.includes('DELETE FROM mobile_auth_codes WHERE code_hash=? AND code_challenge=? AND redirect_uri=? AND expires_at>?'));
  assert.ok(worker.includes('Mobile authorization code has already been used'));
  assert.match(migration, /code_hash TEXT PRIMARY KEY/);
  assert.match(migration, /code_challenge TEXT NOT NULL/);
});

test("mobile sessions use short-lived access tokens and rotating refresh tokens", () => {
  assert.match(worker, /MOBILE_ACCESS_TTL=900/);
  assert.match(worker, /MOBILE_REFRESH_TTL=2592000/);
  assert.match(worker, /access_token_hash/);
  assert.match(worker, /UPDATE mobile_refresh_tokens SET consumed_at=\? WHERE token_hash=\? AND consumed_at IS NULL/);
  assert.match(worker, /Refresh-token reuse detected/);
  assert.match(worker, /UPDATE mobile_sessions SET revoked_at=COALESCE\(revoked_at,\?\) WHERE session_id=\?/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS mobile_refresh_tokens/);
});

test("Main's existing authorization helper accepts only valid mobile bearer sessions", () => {
  assert.match(worker, /Authorization/);
  assert.match(worker, /ms\.access_token_hash=\?/);
  assert.match(worker, /ms\.access_expires_at>\?/);
  assert.match(worker, /ms\.revoked_at IS NULL/);
  assert.match(worker, /p==="\/api\/mobile\/auth\/session"/);
});

test("production deploy requires the D1 migration to be explicitly applied and verified", () => {
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch' && inputs.apply_d1_migrations && !inputs.audit_only"), "D1 migrations must be explicit manual dispatches and forbidden in audit-only mode");
  assert.match(workflow, /20261216_mobile_auth\.sql/);
  assert.match(workflow, /SELECT code_hash FROM mobile_auth_codes LIMIT 0/);
  assert.match(workflow, /SELECT access_token_hash FROM mobile_sessions LIMIT 0/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS mobile_auth_codes/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS mobile_sessions/);
});

assert.match(worker, /bearerRequest=\/\^Bearer \/i.test\(r.headers.get\("Authorization"\)\|\|""\)/);
assert.match(worker, /!bearerRequest&&!isAllowedOrigin\(origin,e\.APP_ORIGIN/);
assert.match(worker, /function googleOidcConfigDiagnostic\(env:Env\)/);
assert.match(worker, /failureStage:"google_oauth_configuration"/);
assert.match(worker, /google_oauth_client_id_missing/);
assert.match(worker, /blogger_oauth_client_secret_missing/);
assert.match(worker, /app_crypto_secret_missing/);
assert.match(worker, /google_redirect_uri_missing/);


test("native Blogger OAuth is user-bound, PKCE-bound, encrypted and short-lived", () => {
  for (const contract of [
    'p==="/api/mobile/blogger/authorization/start"',
    'mobile_blogger_oauth_transactions',
    'encrypted_code_verifier',
    'expires_at',
    'code_challenge_method:"S256"',
    'testagram://oauth/blogger/callback',
  ]) assert.ok(worker.includes(contract), `missing Worker contract: ${contract}`);
  assert.ok(bloggerMigration.includes("state_hash TEXT PRIMARY KEY"));
  assert.ok(bloggerMigration.includes("encrypted_code_verifier TEXT NOT NULL"));
  assert.ok(workflow.includes("20261218_mobile_blogger_oauth_transactions.sql"), "deployment must apply the native Blogger OAuth migration");
  assert.match(workflow, /SELECT state_hash,user_id,encrypted_code_verifier,expires_at FROM mobile_blogger_oauth_transactions LIMIT 0/);
  assert.ok(JSON.parse(packageManifest).scripts["db:init"].includes("20261218_mobile_blogger_oauth_transactions.sql"));
  assert.ok(JSON.parse(packageManifest).scripts["db:migrate-mobile-blogger-oauth"].includes("20261218_mobile_blogger_oauth_transactions.sql"));
});

test("new web and native accounts receive Blogger onboarding inbox notifications", () => {
  assert.ok(worker.includes('if(!existingUser){') && worker.includes('await notifyBloggerOnboarding(e,id,"blogger_onboarding")'));
  assert.ok(worker.includes('notifyBloggerOnboarding(e,pending.user_id,"blogger_setup_required")'));
  assert.ok(worker.includes("INSERT OR IGNORE INTO notification_events"));
  assert.ok(worker.includes("INSERT OR IGNORE INTO notifications"));
  assert.ok(worker.includes("async function resolveBloggerOnboardingNotices"));
  assert.ok(worker.includes("await resolveBloggerOnboardingNotices(e,pending.user_id,onboardingStatus)"));
  assert.match(worker, /DELETE FROM mobile_blogger_oauth_transactions WHERE expires_at<=\?/);
  assert.match(worker, /DELETE FROM mobile_auth_codes WHERE expires_at<=\?/);
  assert.ok(worker.includes("await resolveBloggerOnboardingNotices(e,me.id,status)"),
    "web OAuth and refresh must resolve stale Blogger onboarding notices after discovery");
});

test("native Blogger OAuth callback is namespaced and cannot intercept web OAuth", () => {
  assert.ok(worker.includes('if(mobileBloggerState.startsWith("testagram_mobile_blogger_v1_"))'));
  assert.ok(worker.includes("!/^testagram_mobile_blogger_v1_[A-Za-z0-9_-]{32,128}$/.test(state)"), "the mobile start route must enforce the callback namespace");
  assert.ok(worker.includes('split(/\\s+/)'), "Blogger scopes must be split on whitespace");
  assert.ok(!worker.includes('split(/\\\\s+/)'), "scope parser must not match a literal backslash-s");
});

test("new web accounts enter Testagram without mandatory Blogger authorization", () => {
  assert.ok(worker.includes('existingUser?e.APP_ORIGIN+e.APP_BASE_PATH+"?connected=1":e.APP_ORIGIN+e.APP_BASE_PATH+"?welcome=1"'));
  assert.ok(!worker.includes('existingUser?e.APP_ORIGIN+e.APP_BASE_PATH+"?connected=1":new URL("/auth/blogger/start",r.url).toString()'));
  assert.ok(frontend.includes("<AuthPanel apiBase={API_BASE} googleUrl={API_BASE+\"/auth/google/start\"}"));
  assert.ok(authPanel.includes("Continue with Google") && authPanel.includes("new members get a Testagram profile automatically"));
  assert.ok(!authPanel.includes("Create account with Google"), "the same Google OAuth route must not be presented as two separate actions");
  assert.ok(frontend.includes("Blogger access is requested separately"));
  assert.ok(worker.includes('scope:"openid email profile https://www.googleapis.com/auth/blogger"'));
  assert.ok(frontend.includes('initialStatus==="blogger_setup_required"'));
  assert.ok(frontend.includes('if(!leftTestagram||!active)return'));
  assert.ok(frontend.includes('fetch(API_BASE+"/api/blogs/refresh",{method:"POST",credentials:"include"})'));
  assert.ok(frontend.includes('window.addEventListener("focus",onFocus)'));
  assert.ok(frontend.includes('document.addEventListener("visibilitychange",onVisibility)'));
  assert.ok(notificationCenter.includes('kind === "blogger_onboarding"'));
  assert.ok(notificationCenter.includes('kind === "blogger_setup_required"'));
  assert.ok(notificationCenter.includes('href={apiBase + "/auth/blogger/start"}'));
  assert.ok(notificationCenter.includes('href="https://www.blogger.com/"'));
});

test("native Blogger callback discovers every writable blog and schedules unified ingestion", () => {
  assert.ok(worker.includes("listAllBloggerBlogs(pending.user_id,tok.access_token,e,refreshToken)"));
  assert.ok(worker.includes("persistConnectedBloggerBlogs(e,pending.user_id,blogs)"));
  assert.ok(worker.includes("syncPublicCreatorContent(e,pending.user_id)"));
  assert.ok(worker.includes("blogger_setup_required"));
});


test("web authentication presents one Google entry with clear identity and Blogger separation", () => {
  assert.match(authPanel, /Welcome to Testagram/);
  assert.match(authPanel, /Continue with Google/);
  assert.match(authPanel, /auth-panel__google/);
  assert.match(authPanel, /emailPasswordEnabled/);
  assert.match(frontend, /Blogger access is requested separately/);
  assert.match(styles, /\.auth-panel/);
});

test("web logout revokes the signed cookie session without depending on profile bootstrap", () => {
  const start = worker.indexOf('if(p==="/auth/logout"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/me")', start);
  assert.ok(start >= 0 && end > start, "web logout route must exist before account bootstrap");
  const route = worker.slice(start, end);
  assert.match(route, /\[sessionId,signature\]=raw\.split\("\."\)/);
  assert.match(route, /await sign\(sessionId,e\)===signature/);
  assert.match(route, /DELETE FROM sessions WHERE id_hash=\?/);
  assert.doesNotMatch(route, /current\(r,e\)/, "logout must not depend on a successful profile/session bootstrap query");
  assert.match(route, /status:204/);
  assert.match(route, /flixnet_session=; HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=0/);
  assert.match(frontend, /fetch\(API_BASE\+"\/auth\/logout",\{method:"POST",credentials:"include",cache:"no-store"/);
  assert.match(frontend, /serverRevoked=r\.ok/);
  assert.match(frontend, /setAccountUser\(null\)/);
});


test("unauthenticated /api/me bootstrap exits before profile and identity D1 reads", () => {
  const routeStart = worker.indexOf('if(p==="/api/me")');
  assert.notEqual(routeStart, -1, "Main must retain the /api/me route");
  const unauthenticatedReturn = worker.indexOf("if(!me)return json({user:null})", routeStart);
  const firstProfileWrite = worker.indexOf("INSERT OR IGNORE INTO testagram_email_identities", routeStart);
  const firstProfileRead = worker.indexOf("SELECT p.blogger_profile_url", routeStart);
  assert.ok(unauthenticatedReturn > routeStart, "unauthenticated requests must return the empty account envelope");
  assert.ok(firstProfileWrite === -1 || unauthenticatedReturn < firstProfileWrite,
    "unauthenticated requests must not attempt identity writes");
  assert.ok(firstProfileRead === -1 || unauthenticatedReturn < firstProfileRead,
    "unauthenticated requests must not query profile tables");
});

test("public Pages read route has every required table in the canonical D1 schema", () => {
  const routeStart = worker.indexOf('if(p==="/api/pages"&&r.method==="GET")');
  assert.notEqual(routeStart, -1, "Main must retain the public Pages read route");
  for (const table of ["social_pages", "page_follows", "page_members", "users"]) {
    assert.match(schema, new RegExp("CREATE TABLE IF NOT EXISTS " + table + "\\s*\\("),
      "canonical D1 schema must define " + table);
  }
});
