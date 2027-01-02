import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = read("src/main.tsx");
const settings = read("src/BloggerConnectionSettings.tsx");
const worker = read("worker/index.ts");
const access = read("worker/blogger-access.ts");
const workerModules = [
  worker,
  read("worker/federation.ts"),
  read("worker/blogger-media.ts"),
  read("worker/blogger-websub.ts"),
  read("worker/federated-media-ingestion.ts"),
  read("worker/webpush.ts"),
  read("worker/youtube.ts")
].join("\\n");

test("all Cloudflare Worker modules avoid unsupported redirect:error mode", () => {
  assert.doesNotMatch(workerModules, /redirect\s*:\s*"error"/);
  assert.ok((workerModules.match(/redirect\s*:\s*"manual"/g)||[]).length >= 20, "Blogger, federation, media, Web Push and YouTube fetches use supported manual redirect handling");
});

test("Blogger API fetch uses Workers-supported manual redirects without forwarding OAuth tokens", () => {
  const start = worker.indexOf("async function fetchBloggerApi");
  const end = worker.indexOf("type BloggerBlogRecord", start);
  assert.ok(start >= 0 && end > start, "shared Blogger API fetch helper must exist");
  const helper = worker.slice(start, end);
  assert.match(helper, /redirect:"manual"/);
  assert.doesNotMatch(worker, /redirect:"error"/);
  assert.ok((worker.match(/redirect:"manual"/g)||[]).length >= 15, "all Worker fetches must use supported explicit redirect handling");
});

test("background Blogger ingestion uses the shared authenticated helper for all account-owned reads", () => {
  const publicBackfill = worker.slice(worker.indexOf("function schedulePublicPostsBackfill"), worker.indexOf("const publicVideoIndexRepairs"));
  const creatorSync = worker.slice(worker.indexOf("async function syncPublicCreatorContent"), worker.indexOf("async function syncConnectedYouTubeSources"));
  assert.match(publicBackfill, /fetchBloggerApiForUser\(bloggerApiUrl\(/);
  assert.match(creatorSync, /fetchBloggerApiForUser\(bloggerApiUrl\(/);
  assert.match(creatorSync, /fetchBloggerApiForUser\(endpoint,/);
  assert.doesNotMatch(publicBackfill + creatorSync, /fetch\(bloggerApiUrl\([\s\S]{0,260}?headers:\{authorization:"Bearer "\+/);
});

test("existing Blogger grants are actively synchronized during account bootstrap", () => {
  const bootstrap = app.slice(app.indexOf('fetch(API_BASE+"/api/me"'));
  assert.match(bootstrap, /initialStatus==="blogger_setup_required"/);
  assert.match(bootstrap, /legacyBloggerGrantNeedsReverification=initialStatus==="authorization_required"/);
  assert.match(bootstrap, /setBloggerOnboarding\(\{status:"discovering"/);
  assert.match(bootstrap, /fetch\(API_BASE\+"\/api\/blogs\/refresh",\{method:"POST",credentials:"include",cache:"no-store"\}\)/);
  assert.match(bootstrap, /applyBlogs\(Array\.isArray\(result\.blogs\)\?result\.blogs:\[\]/);
  assert.match(bootstrap, /result\.lastErrorCode/);
});


test("Blogger sync status keeps every paginated full crawl pending until its final page", () => {
  const start = worker.indexOf('if(p==="/api/blogs/sync-status"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/posts"&&r.method==="POST")', start);
  assert.ok(start >= 0 && end > start, "authenticated Blogger sync status route must exist");
  const route = worker.slice(start, end);
  assert.match(route, /s\.completed=1 AND s\.page_token IS NULL/);
  assert.match(route, /s\.user_id IS NULL OR s\.completed=0 OR s\.page_token IS NOT NULL/);
  assert.match(route, /s\.completed=0 AND s\.page_token IS NOT NULL/);
  assert.match(route, /syncing:pendingBlogs>0,ready:totalBlogs>0&&pendingBlogs===0/);
});

test("first Blogger post synchronization exposes readiness and refreshes web feeds only after indexing", () => {
  const start = worker.indexOf('if(p==="/api/blogs/sync-status"&&r.method==="GET")');
  const end = worker.indexOf('if(p==="/api/posts"&&r.method==="POST")', start);
  assert.ok(start >= 0 && end > start, "authenticated Blogger sync status route must exist");
  const route = worker.slice(start, end);
  assert.match(route, /blogger_video_sync_state/);
  assert.match(route, /s\.completed=1 AND s\.page_token IS NULL/);
  assert.match(route, /pendingBlogs>0/);
  assert.match(route, /indexedPosts/);
  assert.match(app, /async function waitForBloggerSync/);
  assert.match(app, /\/api\/blogs\/sync-status/);
  assert.match(app, /if\(result\.syncQueued\)\{const sync=await waitForBloggerSync\(API_BASE\)/);
  assert.match(app, /setBloggerSyncRevision\(value=>value\+1\)/);
  assert.match(app, /\[refresh,page,bloggerSyncRevision\]/);
});

test("the profile presents safe recovery guidance without exposing internal Blogger diagnostics", () => {
  assert.match(app, /bloggerOnboarding\.status==="discovery_error"&&<>\s*<p className="account-footnote" role="status">\{bloggerOnboarding\.last_error_code==="d1_daily_row_write_limit"\?/);
  assert.match(app, /Testagram reached its temporary database write allowance while saving your Blogger connection/);
  assert.match(app, /Your Google sign-in is complete, but we couldn't finish loading your Blogger blogs just yet/);
  assert.doesNotMatch(app, /Error reference: <b>\{bloggerOnboarding\.last_error_code/);
  assert.match(app, /last_error_code:diagnostic/);
  assert.match(app, /Retry Blogger discovery/);
  assert.match(app, /Your existing blogs, connections and posts are safe/);
});

test("the profile never tells an account to create a blog before a fresh discovery attempt", () => {
  assert.match(settings, /"discovering"/);
  assert.match(settings, /Testagram is checking the connected Google account for every Blogger blog/);
  assert.match(settings, /No Blogger blogs connected/);
  assert.doesNotMatch(settings, /Create a Blogger blog/, "do not offer blog creation while existing account recovery is unresolved");
  assert.match(settings, /Do not create another blog if you already own one/);
  assert.match(settings, /Reconnect the Google account that owns my existing blogs/);
  assert.match(settings, /Check my existing Blogger blogs/);
  assert.match(settings, /Google\/Blogger diagnostic/);
});

test("the discovery endpoint returns every writable blog owned by the connected Google account", () => {
  const start = worker.indexOf('if(p==="/api/blogs/refresh"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/posts"&&r.method==="POST")', start);
  assert.ok(start >= 0 && end > start, "authenticated refresh route must exist");
  const route = worker.slice(start, end);
  assert.match(worker, /users\/self\/blogs/);
  const discovery = worker.slice(worker.indexOf("async function listAllBloggerBlogs"), worker.indexOf("async function persistConnectedBloggerBlogs"));
  assert.match(discovery, /fetchBloggerApiForUser\(url,userId,e,token,refreshTokenOverride\)/);
  assert.match(discovery, /bloggerApiFailureHint\(response\)/);
  assert.ok(discovery.includes("response.status===404&&/(?:notFound|not_found)/i.test(hint)"),
    "a verified Google account with no Blogger profile must become setup-required, not discovery_error");
  assert.match(worker, /async function resolveBloggerOnboardingNotices/);
  assert.match(worker, /await resolveBloggerOnboardingNotices\(e,me\.id,status\)/,
    "returning after creating a blog must resolve stale inbox setup notices");
  assert.match(worker, /listAllBloggerBlogs\(me\.id,tok\.access_token,e,refreshToken\)/);
  assert.match(worker, /url\.searchParams\.set\("fetchUserInfo","true"\)/);
  assert.match(worker, /blogUserInfos/);
  assert.match(discovery, /normalizeBloggerBlogListPage<BloggerBlogRecord>\(payload\)/);
  assert.match(discovery, /applyBloggerUserInfoRoles\(normalized\.items,normalized\.blogUserInfos\)/);
  assert.match(access, /blog_user_info\?\.blogId/);
  assert.match(access, /roles\.get\(String\(blog\.id/);
  assert.match(worker, /isWritableBloggerRole\(blog\.role\)/);
  assert.match(route, /persistConnectedBloggerBlogs\(e,me\.id,discovered\)/);
  assert.match(worker, /shouldPreserveExistingBloggerLinks\(discovered\.length,Number\(existing\?\.count\|\|0\)\)/);
  assert.ok(worker.includes("if(preserveExisting){") && worker.includes("preservedExistingConnections:true,restoredRevokedConnections:0,revokedBlogCount:Number(revokedCount?.count||0)"), "empty discovery preserves existing links and returns aggregate revoked-link diagnostics");
assert.match(worker, /restoredRevokedConnections:Number\(revoked\?\.count\|\|0\)/, "a successful full discovery must report previously revoked links it safely reactivates");
assert.match(worker, /restoredRevokedConnections:reconciliation\.restoredRevokedConnections/, "the refresh response must expose only the aggregate recovery count");
assert.match(worker, /revokedBlogCount:Number\(revokedCount\?\.count\|\|0\)/, "refresh must report the aggregate count of links still awaiting permission recovery");
assert.match(worker, /revokedBlogCount:reconciliation\.revokedBlogCount/, "the refresh response must expose only the aggregate revoked-link count");
  assert.match(route, /discoveryWarning:reconciliation\.preservedExistingConnections/);
  assert.match(route, /discoveredBlogCount:reconciliation\.discoveredCount/);
  assert.match(route, /connectedBlogCount:\(ownedBlogs\.results\|\|\[\]\)\.length/);
  assert.match(route, /preservedExistingConnections:reconciliation\.preservedExistingConnections/);
  assert.ok(worker.includes("SELECT COUNT(*) AS count FROM connected_blogs WHERE user_id=? AND blog_id<>?"));
  assert.doesNotMatch(worker, /SELECT COUNT\(\) AS count FROM connected_blogs WHERE user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(route, /knownBlogCount:Number\(knownBlogState\?\.total\|\|0\)/);
  assert.match(route, /revokedBlogCount:reconciliation\.revokedBlogCount/);
  assert.match(app, /Number\(data\.revokedBlogCount\|\|0\)>0&&blogs\.length===0/);
  assert.doesNotMatch(app, /Create a Blogger blog only if you do not already own one/);
  assert.match(app, /Do not create another blog while recovering existing Blogger access/);
  assert.match(app, /latest discovery did not confirm any blogs where it has publishing access/);
  assert.match(app, /data\.preservedExistingConnections===true/);
  assert.match(route, /SELECT blog_id,name,url,role FROM connected_blogs WHERE user_id=\? AND upper\(role\) IN \('ADMIN','AUTHOR'\) ORDER BY name/);
  assert.match(route, /onboardingStatus:status/);
});


test("manual Blogger post sync is authenticated, owner-scoped, bounded and resumes through the shared lease-aware engine", () => {
  const start = worker.indexOf('if(p==="/api/blogs/sync"&&r.method==="POST")');
  const end = worker.indexOf('if(p==="/api/blogs/sync-status"&&r.method==="GET")', start);
  assert.ok(start >= 0 && end > start, "dedicated member Blogger post-sync route must exist");
  const route = worker.slice(start, end);
  assert.match(route, /current\(r,e\)/);
  assert.match(route, /rateLimited\(r,e,"blogger:sync",3,60,me\.id\)/);
  assert.match(route, /connected_blogs WHERE user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(route, /syncPublicCreatorContent\(e,me\.id,true\)/);
  assert.match(route, /ctx\.waitUntil\(syncTask/);
  assert.match(app, /requestBloggerPostSync\(API_BASE\)/, "both discovery paths explicitly start post synchronization");
  assert.match(route, /202/);
  assert.match(worker, /async function syncPublicCreatorContent\(e:Env,onlyUserId\?:string,forceRefresh=false,onlyBlogId\?:string,immediateWake=false,allowQuotaJournal=true\)/);
  assert.match(worker, /lease_token/);
  assert.match(worker, /nextPageToken/);
  assert.match(worker, /Reconcile deletions\/unpublishes only after a complete, successful full crawl/);
});

test("Blogger discovery errors retry safely and retain the linked Blogger identity", () => {
  assert.match(app, /bloggerOnboarding\.status!==\"discovery_error\"/);
  assert.match(app, /setInterval\(\(\)=>void retryDiscovery\(\),5\*60\*1000\)/);
  assert.match(app, /googleEmail:bloggerOnboarding\.googleEmail\|\|null/);
  assert.doesNotMatch(app, /googleEmail:accountUser\.email\|\|null/);
});

test("manual Blogger refresh waits for indexing, refreshes the unified feed and displays every connected blog", () => {
  assert.match(app, /const refreshBloggerBlogs=async\(\)=>/);
  assert.match(app, /fetch\(API_BASE\+"\/api\/blogs\/refresh",\{method:"POST",credentials:"include",cache:"no-store"\}\)/);
  assert.match(app, /if\(data\.syncQueued\)\{const sync=await waitForBloggerSync\(API_BASE\)/);
  assert.match(app, /setBloggerSyncRevision\(value=>value\+1\)/);
  assert.match(app, /connectedBlogs\.map\(blog=><a key=\{blog\.blog_id\}/);
  assert.match(app, /onClick=\{\(\)=>void refreshBloggerBlogs\(\)\}>Check my existing Blogger blogs/);
  assert.match(app, /onClick=\{\(\)=>void refreshBloggerBlogs\(\)\}>Refresh my Blogger blogs/);
});


test("Blogger OAuth diagnostics distinguish disabled APIs, consent, redirect and client configuration failures", () => {
  const start = worker.indexOf("function safeDiagnosticCode");
  const end = worker.indexOf("export default", start);
  assert.ok(start >= 0 && end > start, "the Worker must expose one bounded diagnostic classifier");
  const classifier = worker.slice(start, end);
  for (const code of [
    "blogger_api_not_enabled",
    "google_redirect_uri_mismatch",
    "google_oauth_client_configuration",
    "google_oauth_scope_invalid",
    "google_consent_denied",
    "google_invalid_grant",
    "blogger_scope_or_permission_denied",
    "blogger_api_forbidden",
    "provider_network_error",
    "persistence_error",
  ]) assert.ok(classifier.includes(code), "missing safe diagnostic category: " + code);
  assert.doesNotMatch(classifier, /return\s+message\s*;/, "raw Google/Blogger error messages must never be returned to clients");
  assert.match(worker, /Blogger OAuth discovery failed/);
  assert.match(worker, /blogger=discovery_error&diagnostic=/);
  assert.match(worker, /Unhandled Testagram API error/);
});


test("Blogger settings translate safe provider diagnostics into actionable guidance", () => {
  for (const code of [
    "blogger_api_not_enabled",
    "google_redirect_uri_mismatch",
    "google_oauth_client_configuration",
    "google_oauth_scope_invalid",
    "google_consent_denied",
    "google_invalid_grant",
    "blogger_scope_or_permission_denied",
    "blogger_api_quota_exceeded",
    "blogger_api_unauthorized",
    "blogger_api_forbidden",
    "provider_timeout",
    "provider_network_error",
    "persistence_error",
  ]) assert.ok(settings.includes(code + ":"), "Blogger settings need actionable copy for " + code);
  assert.match(settings, /Your existing blogs and posts are unchanged/);
  assert.match(settings, /existing blog connections remain unchanged/);
});


test("Blogger API failure hints collapse disabled-service details into a safe diagnostic token", () => {
  const start = worker.indexOf("async function bloggerApiFailureHint");
  const end = worker.indexOf("async function mail2bloggerAccessToken", start);
  assert.ok(start >= 0 && end > start, "Blogger API failures must use the shared safe hint parser");
  const hint = worker.slice(start, end);
  assert.match(hint, /accessnotconfigured/);
  assert.match(hint, /service_disabled/);
  assert.match(hint, /has not been used in project/);
  assert.match(hint, /accessNotConfigured/);
  assert.doesNotMatch(hint, /return\s+providerMessage/);
});


test("Blogger profile retains diagnostics internally but keeps OAuth notices member-safe", () => {
  const callback = app.slice(app.indexOf('const url=new URL(window.location.href),result=url.searchParams.get("blogger")'), app.indexOf('const validConnectedBlogs=', app.indexOf('const url=new URL(window.location.href),result=url.searchParams.get("blogger")')));
  assert.match(callback, /last_error_code:diagnostic\|\|current\.last_error_code\|\|"blog_list_refresh_pending"/);
  assert.match(callback, /console\.warn\("\[Testagram\] Blogger OAuth callback diagnostic"/);
  assert.match(callback, /setNotice\(baseMessage\)/);
  assert.doesNotMatch(callback, /Diagnostic code:/);
  assert.match(app, /blog_list_refresh_pending/);
  assert.match(app, /Your existing blogs, connections and posts are safe/);
});


test("manual Blogger refresh keeps forensic diagnostics in logs and shows a safe recovery message", () => {
  const start = app.indexOf("const refreshBloggerBlogs=async()=>");
  const end = app.indexOf('React.useEffect(()=>{if(page!=="pages"||!selectedPage)', start);
  assert.ok(start >= 0 && end > start, "manual Blogger refresh handler must exist");
  const refresh = app.slice(start, end);
  assert.match(refresh, /const raw=await response\.text\(\)/);
  assert.match(refresh, /parsedResponse=true;try\{data=raw\?JSON\.parse\(raw\):\{\}\}catch\{parsedResponse=false\}/);
  assert.match(refresh, /blogger_refresh_non_json_http_/);
  assert.ok(refresh.includes('"blogger_refresh_internal_http_"+response.status'));
  assert.match(refresh, /response\.headers\.get\("cf-ray"\)/);
  assert.match(refresh, /console\.warn\("\[Testagram\] Blogger discovery request failed"/);
  assert.match(refresh, /requestId:data\.requestId\|\|edgeRequestId/);
  assert.match(refresh, /We couldn't finish connecting to Blogger just now/);
  assert.doesNotMatch(refresh, /Diagnostic code:|Reference:/);
});


test("automatic Blogger bootstrap also preserves edge HTTP diagnostics instead of replacing them with a generic code", () => {
  const start = app.indexOf('fetch(API_BASE+"/api/me"');
  const end = app.indexOf('React.useEffect(()=>{\\n  if(!API_BASE||!accountUser', start);
  const bootstrap = app.slice(start, end > start ? end : undefined);
  assert.match(bootstrap, /const raw=await response\.text\(\)/);
  assert.ok(bootstrap.includes('"account_bootstrap_http_"+response.status'));
  assert.match(bootstrap, /response\.headers\.get\("cf-ray"\)/);
  assert.match(bootstrap, /setNotice\(error instanceof Error\?error\.message/);
});

test("Blogger read retries are bounded, honor Retry-After, and stop immediately on non-5xx responses", () => {
  const start = worker.indexOf("async function fetchBloggerApi(");
  const end = worker.indexOf("type BloggerBlogRecord", start);
  assert.ok(start >= 0 && end > start, "shared Blogger fetch helper must exist");
  const helper = worker.slice(start, end);
  assert.match(helper, /attempt<3/, "allow at most three attempts");
  assert.match(helper, /response\.status<500\|\|attempt===2/, "return all non-5xx responses immediately and stop after final attempt");
  assert.match(helper, /retry-after/);
  assert.match(helper, /Math\.min\(retryAfter\*1000,1500\)/);
  assert.match(helper, /redirect:"manual"/);
  assert.match(helper, /AbortSignal\.timeout\(timeoutMs\)/);
  assert.doesNotMatch(helper, /authorization[^\n]*console\.(log|warn)/i, "never log bearer credentials");
});

test("account bootstrap and Blogger discovery report their actual failing stage", () => {
  assert.match(app, /fetch\(API_BASE\+"\/api\/me",\{credentials:"include",cache:"no-store"\}\)\.then\(async response=>\{const raw=await response\.text\(\)/);
  assert.match(app, /account_bootstrap_http_/);
  assert.match(app, /Account bootstrap failed/);
  assert.match(app, /blogger_refresh_internal_http_/);
  assert.match(app, /blogger_refresh_network_error/);
  assert.doesNotMatch(app, /blogger_api_http_/,
    "a Testagram HTTP 500 must not be mislabeled as a Google Blogger API failure");
});

test("Blogger WebSub subscriptions are owner-bound and use verified HTTPS hub advertisements", () => {
  const websub = read("worker/blogger-websub.ts");
  assert.match(websub, /rel\?\.toLowerCase\(\) === "hub"/);
  assert.match(websub, /rel\?\.toLowerCase\(\) === "self"/);
  assert.match(websub, /HUB_HOSTS/);
  assert.match(websub, /protocol !== "https:"/);
  assert.match(websub, /hub\.secret/);
  assert.match(websub, /hub\.verify_token/);
  assert.match(websub, /x-hub-signature-256/);
  assert.match(websub, /crypto\.subtle\.verify/);
  assert.match(websub, /1024 \* 1024/);
  assert.match(websub, /subscription_state !== "active"/);
});

test("Blogger WebSub notifications wake only the owning blog and preserve missed wake-ups", () => {
  const websub = read("worker/blogger-websub.ts");
  assert.match(websub, /wake_pending=1,wake_sequence=wake_sequence\+1,last_notification_at=CURRENT_TIMESTAMP/);
  assert.match(worker, /syncPublicCreatorContent\(e,userId,false,blogId,true\)/);
  assert.match(worker, /AND ws\.wake_pending=1/);
  assert.match(worker, /wake_pending=0,updated_at=CURRENT_TIMESTAMP WHERE user_id=\? AND blog_id=\?/);
  assert.match(worker, /onlyBlogId\?:string,immediateWake=false/);
  assert.ok(worker.includes("forceRefresh?1:0,immediateWake?1:0"));
  assert.ok(worker.includes("OR EXISTS(SELECT 1 FROM blogger_websub_subscriptions"));
  assert.match(worker, /wake_sequence=\?/);
  assert.match(worker, /syncWakeSequence/);
});

test("Blogger WebSub is a fast path, while scheduled reconciliation remains the recovery path", () => {
  const websub = read("worker/blogger-websub.ts");
  assert.match(websub, /verification_pending/);
  const migration = read("worker/migrations/20261231_blogger_websub_subscriptions.sql");
  assert.match(migration, /wake_pending INTEGER NOT NULL DEFAULT 0/);
  assert.match(migration, /wake_sequence INTEGER NOT NULL DEFAULT 0/);
  assert.match(worker, /ensureBloggerWebSubSubscription\(e\.DB,e\.APP_CRYPTO_SECRET,blog\.user_id,blog\.blog_id\)/);
  assert.match(worker, /syncPublicCreatorContent\(e\)\.then\(result/);
  const wrangler = read("wrangler.toml");
  assert.match(wrangler, /crons = \["\*\/5 \* \* \* \*"/);
});

test("active unified feeds refresh after member-owned Blogger sync status changes", () => {
  assert.match(app, /checkBloggerSync=async\(\)/);
  assert.match(app, /fetch\(API_BASE\+"\/api\/public\/blogger-feed-revision"/);
  assert.match(app, /setBloggerSyncRevision\(value=>value\+1\)/);
  assert.match(app, /const schedule=\(wait:number\)=>\{if\(timer!==undefined\)window\.clearTimeout\(timer\);timer=window\.setTimeout\(\(\)=>void checkBloggerSync\(\),wait\)\}/);
  assert.match(app, /delayMs=changed\?15000:Math\.min\(delayMs\*2,300000\)/);
  assert.match(app, /window\.addEventListener\("focus",wake\)/);
  assert.match(app, /\[page\]\);/);
});

test("global Blogger feed revision invalidates every viewer's unified feed after successful indexing", () => {
  assert.match(worker, /\/api\/public\/blogger-feed-revision/);
  assert.match(worker, /__testagram_cache\/blogger-feed-revision\/v1/);
  assert.match(worker, /cache-control":"public, max-age=15, s-maxage=30, stale-while-revalidate=30/);
  assert.match(worker, /caches\.default\.delete\(revisionCacheKey\)/);
  assert.match(worker, /INSERT INTO blogger_public_feed_revision\(id,revision,updated_at\)/);
  assert.match(worker, /generationBatches\+\+;/);
  assert.match(worker, /const removalResults=await e\.DB\.batch\(\[e\.DB\.prepare\("DELETE FROM blogger_public_posts/);
  assert.match(worker, /const removed=Number\(removalResults\[0\]\?\.meta\?\.changes\|\|0\);removedPosts\+=removed/);
  const migration = read("worker/migrations/20261231_blogger_websub_subscriptions.sql");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS blogger_public_feed_revision/);
  assert.match(migration, /INSERT OR IGNORE INTO blogger_public_feed_revision\(id, revision\) VALUES\(1, 0\)/);
  assert.match(app, /\/api\/public\/blogger-feed-revision/);
});

test("WebSub subscription discovery runs as bounded background maintenance, never on the post-sync critical path", () => {
  const syncStart = worker.indexOf("async function syncPublicCreatorContent");
  const syncEnd = worker.indexOf("\nasync function ", syncStart + 20);
  const syncBody = worker.slice(syncStart, syncEnd > syncStart ? syncEnd : worker.length);
  assert.doesNotMatch(syncBody, /ensureBloggerWebSubSubscription/);
  assert.match(worker, /async function ensureBloggerWebSubSubscriptions/);
  assert.match(worker, /LIMIT 12/);
  assert.match(worker, /ctx\.waitUntil\(ensureBloggerWebSubSubscriptions\(e,me\.id\)/);
  assert.match(worker, /ctx\.waitUntil\(ensureBloggerWebSubSubscriptions\(e\)\.catch/);
});


test("Blogger is the canonical home for Testagram post metadata and uploaded media manifests", () => {
  const helperStart = worker.indexOf("function mergeTestagramBloggerMetadata");
  const helperEnd = worker.indexOf("function isUnpublishedBloggerDraft", helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, "Blogger metadata helper exists");
  const helper = worker.slice(helperStart, helperEnd);
  assert.match(helper, /JSON\.parse\(existing\)/);
  assert.match(helper, /root\.testagram=\{\.\.\.prior,schema:"testagram\.blogger-metadata\.v1"/);
  assert.match(helper, /media=extractBloggerMediaReferences\(content\)/);
  assert.match(helper, /labels:labels\.slice\(0,50\)/);
  assert.match(helper, /testagram_blogger_metadata_too_large/);

  const publishStart = worker.indexOf('if(p==="/api/posts"&&r.method==="POST")');
  assert.ok(publishStart >= 0, "Blogger publishing route exists");
  const publish = worker.slice(publishStart, publishStart + 50000);
  assert.match(publish, /buildDualRouteBloggerPostMetadata/);
  assert.match(helper, /extractBloggerMediaReferences\(content\)/);
  assert.match(publish, /sourceMediaDraft\?\.post\?\.customMetaData/);

  const sessionStart = worker.indexOf('if(p==="/api/media/upload-session"');
  const sessionEnd = worker.indexOf('if(p==="/api/media/upload"', sessionStart);
  assert.ok(sessionStart >= 0 && sessionEnd > sessionStart, "Blogger media upload-session route exists");
  const session = worker.slice(sessionStart, sessionEnd);
  assert.match(session, /customMetaData:mergeTestagramBloggerMetadata/);
  assert.match(session, /storageProvider:"blogger"/);
  assert.match(session, /ingestionMethod:"blogger-editor"/);

  const mailStart = worker.indexOf("async function reconcileMail2BloggerUploadJob");
  const mailEnd = worker.indexOf("function bloggerCommentText", mailStart);
  assert.ok(mailStart >= 0 && mailEnd > mailStart, "Mail2Blogger reconciliation exists");
  const mail = worker.slice(mailStart, mailEnd);
  assert.match(mail, /customMetaData:mergeTestagramBloggerMetadata/);
  assert.match(mail, /storageProvider:"blogger"/);
  assert.match(mail, /ingestionMethod:"mail2blogger"/);
  assert.match(worker, /storage:"blogger",supported:false,uploadMode:"native-blogger-editor"/,
    "never pretend an undocumented generic Blogger binary-upload API exists");
});


test("Blogger media uploads remain creatable and recoverable when D1 cannot write upload-job rows", () => {
  const routeStart = worker.indexOf('if(p==="/api/media/upload-session"');
  const routeEnd = worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST")', routeStart);
  assert.ok(routeStart >= 0 && routeEnd > routeStart, "Blogger media upload-session route exists");
  const route = worker.slice(routeStart, routeEnd);
  assert.match(route, /blogger-upload-v1:/);
  assert.match(route, /let jobIndexed=false/);
  assert.match(route, /isD1WriteCapacityError\(error\)/);
  assert.match(route, /Blogger media upload will continue without D1 job indexing/);
  assert.match(route, /customMetaData:mergeTestagramBloggerMetadata/);
  assert.match(route, /requestFingerprint:fingerprint/);
  assert.match(route, /storage:"blogger"/);
  assert.match(route, /indexingStatus:jobIndexed\?"indexed":"pending"/);
  assert.match(route, /findBloggerUploadDrafts/);

  const statusStart = worker.indexOf('if(p==="/api/media/upload-status"');
  const statusEnd = worker.indexOf('if(p==="/api/media/draft-sync"', statusStart);
  const status = worker.slice(statusStart, statusEnd);
  assert.match(status, /blogId=u\.searchParams\.get\("blogId"\)/);
  assert.match(status, /if\(!row&&key/);
  assert.match(status, /findBloggerUploadDrafts/);
  assert.match(status, /manifest\.idempotencyKey!==key/);

  const draftSyncStart = worker.indexOf('if(p==="/api/media/draft-sync"');
  const draftSyncEnd = worker.indexOf('if(p==="/api/media/upload-status"', draftSyncStart);
  const draftSync = worker.slice(draftSyncStart, draftSyncEnd);
  assert.match(draftSync, /isD1WriteCapacityError\(error\)/);
  assert.match(draftSync, /blogger:media-draft-sync/);
  const orchestrator = read("src/media-upload-orchestrator.ts");
  assert.match(orchestrator, /upload-status\?key=.*blogId=/);
  assert.match(orchestrator, /const syncMedia = \(syncData as any\)\.media \|\| \{\}/);
  assert.match(orchestrator, /D1 has exhausted today's row writes/);
  assert.match(read("src/BloggerMediaPicker.tsx"), /D1 upload-job index is waiting for daily write capacity/);
  assert.doesNotMatch(orchestrator, /const statusData = await readJson\(statusResponse\)/,
    "Blogger editor verification must use the verified assets returned by draft-sync, not require a D1 upload-job row");
});


test("D1 write exhaustion durably queues owner-scoped Blogger sync references and replays canonical Blogger content", () => {
  const adapter = read("worker/d1-journal.ts");
  const queueStart = worker.indexOf("async function queueBloggerSyncContinuityCommand");
  const queueEnd = worker.indexOf("async function syncPublicCreatorContent", queueStart);
  assert.ok(queueStart >= 0 && queueEnd > queueStart, "bounded Blogger sync journal adapter must exist");
  const queue = worker.slice(queueStart, queueEnd);
  assert.match(queue, /blogger\.blog\.sync\.v1/);
  assert.match(queue, /blogger_onboarding[\s\S]*google_identity_verified_at/);
  assert.match(queue, /connected_blogs[\s\S]*upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(queue, /COALESCE\(pc\.is_private,0\)=0/);
  assert.match(queue, /blog_id:blogId/);
  assert.doesNotMatch(queue, /content_html|post_body|refresh_token|access_token/i,
    "journal stores only owner/blog references, never Blogger content or credentials");
  assert.match(adapter, /"blogger\.blog\.sync\.v1"/);
  assert.match(adapter, /command\.blog_id/);
  assert.match(adapter, /\.\.\.\(command\.blog_id \? \{ blog_id: command\.blog_id \} : \{\}\)/);
  const replayStart = worker.indexOf('if(command.operation==="blogger.blog.sync.v1")');
  const replayEnd = worker.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like', replayStart);
  assert.ok(replayStart >= 0 && replayEnd > replayStart, "Main replay path for Blogger sync commands must exist");
  const replay = worker.slice(replayStart, replayEnd);
  assert.match(replay, /verified_blogger_grant_unavailable/);
  assert.match(replay, /connected_blogs/);
  assert.match(replay, /syncPublicCreatorContent\(e,command\.actor_id,true,command\.blog_id,true,false\)/);
  assert.match(replay, /blogger_sync_replay_deferred/);
  assert.match(worker, /isD1WriteCapacityError\(error\)&&await queueBloggerSyncContinuityCommand/);
  assert.match(worker, /continuityQueued/);
});


test("first-time Blogger OAuth grants survive D1 write exhaustion without making the VPS an identity authority", () => {
  const adapter = read("worker/d1-journal.ts");
  assert.match(adapter, /encrypted_refresh_token\?: string/);
  assert.match(adapter, /encrypted_refresh_token !== undefined/);
  assert.match(adapter, /encrypted_refresh_token: command\.encrypted_refresh_token/);

  const callbackStart = worker.indexOf("const encryptedRefreshToken=await encrypt(refreshToken,e)");
  const callbackEnd = worker.indexOf('if(status==="connected"||status==="blogger_setup_required")', callbackStart);
  assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, "Blogger OAuth persistence boundary exists");
  const callback = worker.slice(callbackStart, callbackEnd);
  assert.match(callback, /persistConnectedBloggerBlogs/);
  assert.match(callback, /oauth_credentials/);
  assert.match(callback, /blogger_onboarding/);
  assert.match(callback, /isD1WriteCapacityError\(error\)&&isD1JournalConfigured\(e\)/);
  assert.match(callback, /operation:"blogger\.blogs\.reconcile\.v1"/);
  assert.match(callback, /encrypted_refresh_token:encryptedRefreshToken/);
  assert.match(callback, /blogger=reconciliation_pending/);

  const replayStart = worker.indexOf('if(command.operation==="blogger.blogs.reconcile.v1"&&command.encrypted_refresh_token)');
  const replayEnd = worker.indexOf('if(command.operation==="blogger.blogs.reconcile.v1"){', replayStart + 20);
  assert.ok(replayStart >= 0 && replayEnd > replayStart, "first-time grant replay is isolated from legacy blog-list reconciliation");
  const replay = worker.slice(replayStart, replayEnd);
  assert.match(replay, /await decrypt\(command\.encrypted_refresh_token,e\)/);
  assert.match(replay, /oauth2\.googleapis\.com\/token/);
  assert.match(replay, /openidconnect\.googleapis\.com\/v1\/userinfo/);
  assert.match(replay, /identity\.sub!==command\.google_sub/);
  assert.match(replay, /listAllBloggerBlogs\(command\.actor_id,tokenData\.access_token,e,refreshToken\)/);
  assert.match(replay, /INSERT INTO oauth_credentials/);
  assert.match(replay, /INSERT INTO connected_blogs/);
  assert.match(replay, /ownedReadback/);
  assert.match(replay, /UPDATE connected_blogs SET role='REVOKED'/);
  assert.match(replay, /d1_journal_blogger_grant_apply_ledger_missing/);
  assert.match(replay, /acknowledgeD1JournalCommand\(e,command\.command_id,lease\.lease_id,"applied"\)/);
  assert.doesNotMatch(replay, /console\.(log|warn|error)\([^\n]*refreshToken|console\.(log|warn|error)\([^\n]*encrypted_refresh_token/,
    "never log OAuth refresh-token material");
});
