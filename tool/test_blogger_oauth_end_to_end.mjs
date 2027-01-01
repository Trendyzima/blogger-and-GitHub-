import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const worker = read("worker/index.ts");
const access = read("worker/blogger-access.ts");
const app = read("src/main.tsx");
const settings = read("src/BloggerConnectionSettings.tsx");
const schema = read("worker/schema.sql");
const deploy = read(".github/workflows/deploy-worker.yml");

test("Blogger OAuth entry points validate configuration before authenticated work", () => {
  assert.ok(worker.includes("function bloggerOAuthConfigDiagnostic(env:Env):string|null"));
  for (const token of ["blogger_oauth_client_id_missing", "blogger_oauth_client_id_invalid", "blogger_oauth_client_secret_missing", "google_redirect_uri_missing", "google_redirect_uri_invalid", "app_crypto_secret_missing"]) {
    assert.ok(worker.includes(token), "missing explicit runtime diagnostic: " + token);
  }
  const webStart = worker.indexOf('if(p==="/auth/blogger/start")');
  const webConfig = worker.indexOf("bloggerOAuthConfigDiagnostic(e)", webStart);
  const webCurrent = worker.indexOf("current(r,e)", webStart);
  assert.ok(webStart >= 0 && webConfig > webStart && webCurrent > webConfig);
  const mobileStart = worker.indexOf('if(p==="/api/mobile/blogger/authorization/start"');
  const mobileConfig = worker.indexOf("bloggerOAuthConfigDiagnostic(e)", mobileStart);
  const mobileCurrent = worker.indexOf("current(r,e)", mobileStart);
  assert.ok(mobileStart >= 0 && mobileConfig > mobileStart && mobileCurrent > mobileConfig);
  assert.match(worker, /diagnosticCode:safeDiagnosticCode/);
  assert.match(worker, /crypto_configuration_error/);
  for (const diagnostic of ["database_busy", "schema_table_missing", "schema_column_missing", "database_read_only", "sql_variable_limit", "database_constraint"]) {
    assert.ok(worker.includes(diagnostic), "missing precise D1 persistence diagnostic: " + diagnostic);
  }
});

test("web Google OAuth uses a browser-bound PKCE cookie and does not require a D1 write", () => {
  const start = worker.indexOf('if(p==="/auth/google/start")');
  const bloggerStart = worker.indexOf('if(p==="/auth/blogger/start")', start);
  const webStart = worker.slice(start, bloggerStart);
  const callbackStart = worker.indexOf('if(p==="/auth/google/callback"){');
  const callbackEnd = worker.indexOf('if(p==="/auth/youtube/start"', callbackStart);
  const callback = worker.slice(callbackStart, callbackEnd);
  assert.match(webStart, /code_challenge_method:"S256"/);
  assert.match(webStart, /flixnet_oauth=/);
  assert.match(webStart, /HttpOnly; Secure; SameSite=Lax/);
  assert.doesNotMatch(webStart, /google_oauth_transactions|\.run\(/);
  assert.match(callback, /cookieState===state&&cookieVerifier&&code/);
  assert.match(callback, /verifier=cookieVerifier/);
  assert.match(callback, /DELETE FROM google_oauth_transactions WHERE state_hash=\? AND expires_at>\? RETURNING encrypted_code_verifier/,
    "legacy in-flight OAuth transactions remain consumable during rollout");
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"web"/);
  assert.match(callback, /createStatelessAuthToken\(e,\{typ:"mobile_code"/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS google_oauth_transactions/);
  assert.match(deploy, /20261226_google_oauth_transactions\.sql/);
});

test("Google OAuth callback validates identity, discovers member-owned blogs and returns safe native diagnostics", () => {
  for (const token of [
    'if(p==="/auth/google/callback"',
    'if(p==="/auth/youtube/callback"',
    "oauth2.googleapis.com/token",
    "verifyGoogleIdToken",
    "identity.email_verified!==true",
    "blogger_scope_missing",
    "refresh_token_missing",
    "listAllBloggerBlogs(pending.user_id,tok.access_token,e,refreshToken)",
    "persistConnectedBloggerBlogs(e,pending.user_id,blogs)",
    "INSERT INTO oauth_credentials",
    "encrypt(refreshToken,e)",
    "google_identity_verified_at",
    "syncPublicCreatorContent(e,pending.user_id)",
    "diagnosticCode?:string",
    '&diagnostic="+encodeURIComponent(diagnosticCode)',
    'finish("authorization_failed",reason)',
  ]) assert.ok(worker.includes(token), "OAuth callback is missing stage: " + token);
  assert.ok(worker.includes("expectedUserId!==me.id"));
  assert.match(worker, /saved!==state/);
});

test("blog discovery handles pagination, role metadata and preserves prior connections on anomalous empty results", () => {
  const start = worker.indexOf("async function listAllBloggerBlogs");
  const end = worker.indexOf("async function persistConnectedBloggerBlogs", start);
  const discovery = worker.slice(start, end);
  assert.match(discovery, /collectBloggerPages/);
  assert.match(discovery, /fetchUserInfo/);
  assert.match(discovery, /normalizeBloggerBlogListPage/);
  assert.match(discovery, /applyBloggerUserInfoRoles/);
  assert.match(discovery, /new Set<string>/);
  assert.match(access, /blog_user_info/);
  assert.match(access, /isWritableBloggerRole/);
  assert.match(worker, /shouldPreserveExistingBloggerLinks/);
  assert.match(worker, /preservedExistingConnections:true/);
});

test("global API write throttling returns a retryable stage-specific error instead of an unhandled 500", () => {
  const guard = worker.slice(worker.indexOf('if(p.startsWith("/api/")&&["POST","PUT","PATCH","DELETE"].includes(r.method)'), worker.indexOf('const emailAuthResponse=', worker.indexOf('if(p.startsWith("/api/")&&["POST","PUT","PATCH","DELETE"].includes(r.method)')));
  assert.match(guard, /write_rate_limit/);
  assert.match(guard, /API write rate-limit persistence failed/);
  assert.match(guard, /Your requested change was not processed; retry shortly/);
  assert.match(guard, /},503\)/);
  assert.match(guard, /requestId/);
});

test("Blogger OAuth callback separates provider discovery from D1 connection persistence and logs the edge request ID", () => {
  const callback = worker.slice(worker.indexOf('const bloggerCookie=getCookie(r,"flixnet_blogger_oauth")'), worker.indexOf('const state=u.searchParams.get("state")||"",code=u.searchParams.get("code")||"";', worker.indexOf('const bloggerCookie=getCookie(r,"flixnet_blogger_oauth")')));
  assert.match(callback, /callbackRequestId=r\.headers\.get\("cf-ray"\)\|\|crypto\.randomUUID\(\)/);
  assert.match(callback, /Blogger OAuth discovery failed/);
  assert.match(callback, /stage:"blog_list"/);
  assert.match(callback, /Blogger OAuth connection persistence failed/);
  assert.match(callback, /stage:"blog_persistence"/);
  assert.doesNotMatch(callback, /blog_list_or_connection_persistence/);
  const classifier = worker.slice(worker.indexOf("function safeDiagnosticCode"), worker.indexOf("export default"));
  assert.match(classifier, /isD1WriteCapacityError\(error\)\)return "d1_daily_row_write_limit"/);
  assert.match(classifier, /isD1ReadCapacityError\(error\)\)return "d1_daily_row_read_limit"/);
  assert.ok(settings.includes("d1_daily_row_write_limit:"), "settings must explain temporary D1 write allowance recovery");
});

test("Blogger refresh core persistence failures return a stage-specific retryable response", () => {
  const start = worker.indexOf('if(p==="/api/blogs/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/blogs/sync-status"', start);
  const refresh = worker.slice(start, end);
  for (const stage of ["blog_persistence", "owned_blog_lookup", "connected_blog_readback", "blog_state_readback", "onboarding_state_write"]) {
    assert.ok(refresh.includes('persistenceStage="' + stage + '"'), "missing persistence failure boundary " + stage);
  }
  assert.match(refresh, /catch\(error\)\{\s*const diagnosticCode=safeDiagnosticCode\(error\);[\s\S]*console\.error\("Blogger refresh core persistence failed"/);
  assert.match(refresh, /if\(isD1WriteCapacityError\(error\)&&isD1JournalConfigured\(e\)\)/, "D1 write quota failures must first attempt durable VPS reconciliation");
  assert.match(refresh, /diagnosticCode:"blogger_persistence_failed",failureStage:persistenceStage,retryable:true\},503\)/);
  assert.ok(settings.includes('blogger_persistence_failed:"Testagram discovered your Blogger blogs'));
  assert.ok(refresh.indexOf("persistConnectedBloggerBlogs(e,me.id,discovered)") < refresh.indexOf("persistenceStage=\"onboarding_state_write\""));
});

test("queued Blogger continuity preserves existing frontend blog state", () => {
  assert.match(app, /"reconciliation_pending"/);
  assert.match(app, /if\(data\.reconciliationQueued\)\{[\s\S]{0,180}setBloggerOnboarding/);
  assert.match(app, /if\(result\.reconciliationQueued\)\{[\s\S]{0,180}setBloggerOnboarding/);
  assert.match(app, /Your verified Blogger blogs are safely queued for connection recovery/);
  assert.match(settings, /status.status==="reconciliation_pending"/);
  assert.match(settings, /Keep your Google authorization connected/);
});

test("non-critical onboarding notice failures cannot turn successful Blogger discovery into HTTP 500", () => {
  const start = worker.indexOf('if(p==="/api/blogs/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/blogs/sync-status"', start);
  const refresh = worker.slice(start, end);
  assert.ok(start >= 0 && end > start, "Blogger refresh route must exist");
  assert.match(refresh, /try\{await resolveBloggerOnboardingNotices\(e,me\.id,status\)\}catch\(error\)/);
  assert.match(refresh, /try\{await notifyBloggerOnboarding\(e,me\.id,"blogger_setup_required"\)\}catch\(error\)/);
  assert.match(refresh, /stage:"onboarding_notices",diagnosticCode:safeDiagnosticCode\(error\)/);
  assert.match(refresh, /stage:"setup_notification",diagnosticCode:safeDiagnosticCode\(error\)/);
  assert.ok(refresh.indexOf("persistConnectedBloggerBlogs(e,me.id,discovered)") < refresh.indexOf("resolveBloggerOnboardingNotices(e,me.id,status)"));
});

test("historical Blogger synchronization is lease-protected and idempotent by canonical post URL", () => {
  assert.match(worker, /async function syncPublicCreatorContent/);
  assert.match(worker, /lease_token/);
  assert.match(worker, /lease_expires_at/);
  assert.ok(worker.includes("ON CONFLICT(post_key) DO UPDATE"));
  assert.ok(worker.includes("WHERE blogger_public_posts.owner_id=excluded.owner_id AND blogger_public_posts.blog_id=excluded.blog_id"));
  assert.ok(worker.includes("WHERE blogger_post_owners.owner_id=excluded.owner_id AND blogger_post_owners.blog_id=excluded.blog_id"));
  assert.match(worker, /nextPageToken/);
  assert.match(worker, /incrementalPoll/);
  assert.ok(worker.includes("Reconcile deletions/unpublishes only after a complete, successful full crawl"));
  assert.match(worker, /invalidateBloggerPublicPostsCache/);
});

test("member feeds and profiles read imported posts under the original Blogger owner", () => {
  assert.match(worker, /FROM blogger_public_posts p JOIN users u ON u\.id=p\.owner_id/);
  assert.match(worker, /cb\.user_id=p\.owner_id AND cb\.blog_id=p\.blog_id/);
  assert.match(app, /\/api\/blogs\/refresh/);
  assert.match(app, /\/api\/blogs\/sync-status/);
  assert.match(app, /waitForBloggerSync/);
  assert.match(app, /bloggerSyncRevision/);
  assert.match(app, /connectedBlogs\.map/);
  assert.match(settings, /Testagram never asks for your Google password/);
  assert.match(settings, /It will not publish through a shared Testagram blog/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS connected_blogs\(blog_id TEXT PRIMARY KEY,user_id TEXT NOT NULL/);
  for (const migration of ["20261209_google_login_blogger_onboarding.sql", "20261213_blogger_connected_google_identity.sql", "20261215_blogger_google_identity_reverification.sql", "20261218_mobile_blogger_oauth_transactions.sql", "20261226_google_oauth_transactions.sql", "20270101_auth_session_revocations.sql"]) {
    assert.ok(deploy.includes(migration), "deployment must apply required Blogger migration " + migration);
  }
});

test("both Blogger synchronization routes resolve ownership through the same canonical Testagram user", () => {
  const journalStart = worker.indexOf('if(command.operation==="blogger.blog.sync.v1")');
  const journalEnd = worker.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like', journalStart);
  const journal = worker.slice(journalStart, journalEnd);
  assert.match(journal, /SELECT id FROM users WHERE id=\?/);
  assert.match(journal, /oauth_credentials c ON c.user_id=b.user_id WHERE b.user_id=\?/);
  assert.match(journal, /connected_blogs cb .* WHERE cb.user_id=\? AND cb.blog_id=\?/);
  assert.match(journal, /syncPublicCreatorContent\(e,command\.actor_id,true,command\.blog_id/);

  const directStart = worker.indexOf('if(p==="/api/blogs/refresh"&&r.method==="POST")');
  const directEnd = worker.indexOf('if(p==="/api/blogs/sync-status"', directStart);
  const direct = worker.slice(directStart, directEnd);
  assert.match(direct, /const me=await current\(r,e\)/);
  assert.match(direct, /oauth_credentials WHERE user_id=\?/);
  assert.match(direct, /accessToken\(me\.id,e\)/);
  assert.match(direct, /listAllBloggerBlogs\(me\.id,token,e\)/);
  assert.match(direct, /persistConnectedBloggerBlogs\(e,me\.id,discovered\)/);

  const websub = worker.slice(worker.indexOf('if(p==="/api/blogger/websub")'), worker.indexOf('if(p==="/api/advertising/funding/callback")'));
  assert.match(websub, /handleBloggerWebSubRequest\(r,e\.DB,e\.APP_CRYPTO_SECRET,async\(userId,blogId\)/);
  assert.match(websub, /syncPublicCreatorContent\(e,userId,false,blogId,true\)/);
  assert.match(schema, /connected_blogs\(blog_id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users\(id\)/);
  assert.match(schema, /oauth_credentials\(user_id TEXT PRIMARY KEY REFERENCES users\(id\)/);
});

test("provider failures become safe, actionable diagnostics without leaking raw Google payloads", () => {
  for (const code of ["blogger_api_not_enabled", "google_redirect_uri_mismatch", "google_oauth_client_configuration", "provider_network_error", "persistence_error", "crypto_configuration_error"]) {
    assert.ok(worker.includes(code), "missing Worker diagnostic " + code);
    assert.ok(settings.includes(code + ":"), "missing user-facing guidance " + code);
  }
  const classifier = worker.slice(worker.indexOf("function safeDiagnosticCode"), worker.indexOf("export default"));
  assert.doesNotMatch(classifier, /return\s+message\s*;/);
});


test("web logout clears private client state and retains a retry action when the API is unreachable", () => {
  const logoutStart = app.indexOf("const logout=async()=>");
  const logoutEnd = app.indexOf("const savePrivacy=async", logoutStart);
  assert.ok(logoutStart >= 0 && logoutEnd > logoutStart);
  const logout = app.slice(logoutStart, logoutEnd);
  assert.match(logout, /serverRevoked=false/);
  assert.ok(logout.includes("catch{/* Keep a retry path only when the API cannot be reached."));
  for (const state of ["setAccountUser(null)", "setConnectedBlogs([])", "setMessages([])", "setNotifications([])", "setPages([])", "setCommunities([])", "setMediaAssets([])", "setAccountOpen(!serverRevoked)", "setLogoutPending(!serverRevoked)"]) assert.ok(logout.includes(state), "logout must clear or preserve the correct state: " + state);
  assert.match(app, /Retry secure sign-out/);
  assert.match(app, /account-signout-primary/);
});

test("web logout requires durable server revocation before clearing the HttpOnly cookie", () => {
  const start = worker.indexOf('if(p==="\\/auth\\/logout"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="\\/api\\/me")', start);
  assert.ok(start >= 0 && end > start);
  const route = worker.slice(start, end);
  assert.match(route, /verifyStatelessAuthToken\\(e,raw,"web"\\)/);
  assert.match(route, /revokeAuthSession\\(e,claims\\.sub,claims\\)/);
  assert.match(route, /DELETE FROM sessions WHERE id_hash=\\?/);
  assert.match(route, /catch\\(error\\)/);
  assert.match(route, /status:503/);
  assert.match(route, /status:204/);
  assert.ok(route.indexOf("revokeAuthSession") < route.indexOf("set-cookie"), "signed session-family revocation must be persisted before clearing the browser cookie");
  assert.ok(route.indexOf("DELETE FROM sessions") < route.indexOf("set-cookie"), "legacy session revocation must be persisted before clearing the browser cookie");
  assert.doesNotMatch(route, /deferred-until-expiry/);
});

test("web Blogger refresh converts uncaught route failures into safe stage-specific diagnostics", () => {
  const start = worker.indexOf('if(p==="\/api\/blogs\/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="\/api\/blogs\/sync-status"', start);
  assert.ok(start >= 0 && end > start, "Blogger refresh route must exist");
  const refresh = worker.slice(start, end);
  assert.match(refresh, /let refreshStage="session_lookup";\s*try\{/);
  for (const stage of ["rate_limit", "oauth_grant_lookup", "access_token", "blog_discovery", "onboarding_notices", "setup_notification", "sync_queue"]) {
    assert.ok(refresh.includes('refreshStage="' + stage + '"'), "missing refresh stage " + stage);
  }
  assert.match(refresh, /catch\(error\)\{\s*const diagnosticCode=safeDiagnosticCode\(error\),requestId=/);
  assert.match(refresh, /diagnosticCode,failureStage:refreshStage,requestId,retryable:true\},503\)/);
  assert.match(refresh, /Unhandled Blogger refresh failure/);
});
