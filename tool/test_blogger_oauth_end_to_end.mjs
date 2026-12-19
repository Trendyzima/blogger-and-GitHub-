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

test("Blogger OAuth start validates runtime config before session lookup and rate limiting", () => {
  assert.match(worker, /function bloggerOAuthConfigDiagnostic\(env:Env\):string\|null/);
  for (const token of ["blogger_oauth_client_id_missing", "blogger_oauth_client_id_invalid", "blogger_oauth_client_secret_missing", "google_redirect_uri_missing", "google_redirect_uri_invalid", "app_crypto_secret_missing"]) {
    assert.ok(worker.includes(token), "missing explicit runtime diagnostic: " + token);
  }
  const start = worker.slice(worker.indexOf('if(p==="/auth/blogger/start")'), worker.indexOf('if(p==="/auth/blogger/mail2blogger/start")'));
  assert.ok(start.indexOf("bloggerOAuthConfigDiagnostic(e)") < start.indexOf("current(r,e)"));
  assert.ok(start.indexOf("bloggerOAuthConfigDiagnostic(e)") < start.indexOf('rateLimited(r,e,"blogger:oauth-start"'));
  assert.match(start, /diagnosticCode:safeDiagnosticCode/);
  assert.match(worker, /crypto_configuration_error/);
  const mobileStart = worker.slice(worker.indexOf('if(p==="/api/mobile/blogger/authorization/start")'), worker.indexOf('if(p==="/api/mobile/auth/exchange")'));
  assert.ok(mobileStart.indexOf("bloggerOAuthConfigDiagnostic(e)") < mobileStart.indexOf("current(r,e)"));
  assert.match(mobileStart, /diagnosticCode:safeDiagnosticCode/);
});

test("OAuth callback verifies Google identity and Blogger scope before saving the member-owned grant", () => {
  const start = worker.indexOf('if(p==="/auth/google/callback")');
  const end = worker.indexOf('if(p==="/auth/youtube/callback")', start);
  assert.ok(start >= 0 && end > start, "Google callback route must exist");
  const callback = worker.slice(start, end);
  for (const token of [
    "oauth2.googleapis.com/token",
    "verifyGoogleIdToken",
    "identity.email_verified!==true",
    "blogger_scope_missing",
    "refresh_token_missing",
    "listAllBloggerBlogs(me.id,tok.access_token,e,refreshToken)",
    "persistConnectedBloggerBlogs(e,me.id,blogs)",
    "INSERT INTO oauth_credentials",
    "encrypt(refreshToken,e)",
    "google_identity_verified_at",
    "syncPublicCreatorContent(e,me.id)",
  ]) assert.ok(callback.includes(token), "OAuth callback is missing stage: " + token);
  assert.match(callback, /expectedUserId!==me\.id/);
  assert.match(callback, /saved!==state/);
  assert.match(callback, /diagnosticCode\?:string/);
  assert.match(callback, /diagnostic=\"\+encodeURIComponent\(diagnosticCode\)/);
  assert.match(callback, /finish\(\"authorization_failed\",reason\)/);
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

test("historical Blogger synchronization is lease-protected and idempotent by canonical post URL", () => {
  const start = worker.indexOf("async function syncPublicCreatorContent");
  const end = worker.indexOf("async function syncConnectedYouTubeSources", start);
  assert.ok(start >= 0 && end > start, "shared creator sync engine must exist");
  const sync = worker.slice(start, end);
  assert.match(sync, /lease_token/);
  assert.match(sync, /lease_expires_at/);
  assert.match(sync, /ON CONFLICT\(post_key\) DO UPDATE/);
  assert.match(sync, /WHERE blogger_public_posts\.owner_id=excluded\.owner_id AND blogger_public_posts\.blog_id=excluded\.blog_id/);
  assert.match(sync, /WHERE blogger_post_owners\.owner_id=excluded\.owner_id AND blogger_post_owners\.blog_id=excluded\.blog_id/);
  assert.match(sync, /nextPageToken/);
  assert.match(sync, /incrementalPoll/);
  assert.match(sync, /Reconcile deletions\/unpublishes only after a complete, successful full crawl/);
  assert.match(sync, /invalidateBloggerPublicPostsCache/);
  assert.match(sync, /invalidatePublicFeedCache/);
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
  for (const migration of ["20261209_google_login_blogger_onboarding.sql", "20261213_blogger_connected_google_identity.sql", "20261215_blogger_google_identity_reverification.sql", "20261218_mobile_blogger_oauth_transactions.sql"]) {
    assert.ok(deploy.includes(migration), "deployment must apply required Blogger migration " + migration);
  }
});

test("provider failures become safe, actionable diagnostics without leaking raw Google payloads", () => {
  for (const code of ["blogger_api_not_enabled", "google_redirect_uri_mismatch", "google_oauth_client_configuration", "provider_network_error", "persistence_error", "crypto_configuration_error"]) {
    assert.ok(worker.includes(code), "missing Worker diagnostic " + code);
    assert.ok(settings.includes(code + ":"), "missing user-facing guidance " + code);
  }
  const classifier = worker.slice(worker.indexOf("function safeDiagnosticCode"), worker.indexOf("export default"));
  assert.doesNotMatch(classifier, /return\s+message\s*;/);
});
