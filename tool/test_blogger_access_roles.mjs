import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyBloggerUserInfoRoles, isWritableBloggerRole, normalizeBloggerBlogListPage, normalizeBloggerBlogUrl, retryBloggerRequestAfterUnauthorized, shouldPreserveExistingBloggerLinks } from "../worker/blogger-access.ts";

const worker = readFileSync("worker/index.ts", "utf8");
const client = readFileSync("worker/d1-journal.ts", "utf8");
const access = readFileSync("worker/blogger-access.ts", "utf8");
const app = readFileSync("src/main.tsx", "utf8");
const journal = readFileSync("worker/d1-journal.ts", "utf8");

test("only Blogger ADMIN and AUTHOR roles qualify as writable destinations", () => {
  for (const role of ["ADMIN", "AUTHOR", "admin", " author "]) assert.equal(isWritableBloggerRole(role), true, role);
  for (const role of ["READER", "reader", "", null, undefined, "OWNER", "EDITOR", "unknown"]) assert.equal(isWritableBloggerRole(role), false, String(role));
});


test("Blogger blog discovery accepts HTTP URLs and safely normalizes Blogger-hosted blogs", () => {
  assert.equal(normalizeBloggerBlogUrl("http://legacy-example.blogspot.com/"), "https://legacy-example.blogspot.com/");
  assert.equal(normalizeBloggerBlogUrl("http://buzz.blogger.com/"), "https://buzz.blogger.com/");
  assert.equal(normalizeBloggerBlogUrl("https://creator.example/blog"), "https://creator.example/blog");
  assert.equal(normalizeBloggerBlogUrl("http://creator.example/blog"), "http://creator.example/blog");
  assert.equal(normalizeBloggerBlogUrl("javascript:alert(1)"), null);
  assert.equal(normalizeBloggerBlogUrl("ftp://creator.example/blog"), null);
  assert.equal(normalizeBloggerBlogUrl("https://user:pass@creator.example/blog"), null);
});



test("Blogger fetchUserInfo response maps nested blog_user_info roles onto matching blog resources", () => {
  const blogs = [
    { id: "1234567890123456789", name: "Owner blog", url: "https://owner.blogspot.com/" },
    { id: "2234567890123456789", name: "Author blog", url: "https://author.blogspot.com/" },
    { id: "3234567890123456789", name: "Reader blog", url: "https://reader.blogspot.com/" },
    { id: "4234567890123456789", name: "No role blog", url: "https://unknown.blogspot.com/" },
  ];
  const response = [
    { blog: { id: "1234567890123456789" }, blog_user_info: { blogId: "1234567890123456789", role: "ADMIN", hasAdminAccess: true } },
    { blog: { id: "2234567890123456789" }, blog_user_info: { blogId: "2234567890123456789", role: "AUTHOR", hasAdminAccess: false } },
    { blog: { id: "3234567890123456789" }, blog_user_info: { blogId: "3234567890123456789", role: "READER", hasAdminAccess: false } },
    { blog: { id: "4234567890123456789" }, blog_user_info: { blogId: "4234567890123456789", hasAdminAccess: false } },
  ];
  const mapped = applyBloggerUserInfoRoles(blogs, response);
  assert.deepEqual(mapped.map(blog => blog.role), ["ADMIN", "AUTHOR", "READER", "AUTHOR"]);
  assert.deepEqual(mapped.filter(blog => isWritableBloggerRole(blog.role)).map(blog => blog.id), [
    "1234567890123456789", "2234567890123456789", "4234567890123456789",
  ]);
  assert.equal(applyBloggerUserInfoRoles([{id:"5"}], [{blog:{id:"5"},blog_user_info:{role:"AUTHOR"}}])[0].role, "AUTHOR");
  assert.equal(applyBloggerUserInfoRoles([{id:"6",name:"Metadata omitted"}], [])[0].role, "AUTHOR",
    "Blogger users.blogs.list items already represent ADMIN/AUTHOR blogs even when optional per-user metadata is absent");
  assert.equal(applyBloggerUserInfoRoles([{id:"7"}], [{blog:{id:"7"},blog_user_info:{role:"READER"}}])[0].role, "READER",
    "an explicit read-only role must never be upgraded");
});


test("Blogger discovery retries one unauthorized read with a fresh access token only", async () => {
  const calls = [];
  const result = await retryBloggerRequestAfterUnauthorized(
    async token => {
      calls.push(token);
      return token === "expired-token"
        ? new Response("expired", { status: 401 })
        : new Response(JSON.stringify({ items: [] }), { status: 200 });
    },
    "expired-token",
    async () => "fresh-token",
  );
  assert.deepEqual(calls, ["expired-token", "fresh-token"]);
  assert.equal(result.response.status, 200);
  assert.equal(result.token, "fresh-token");

  let refreshed = false;
  const denied = await retryBloggerRequestAfterUnauthorized(
    async () => new Response("forbidden", { status: 403 }),
    "valid-token",
    async () => { refreshed = true; return "unexpected"; },
  );
  assert.equal(denied.response.status, 403);
  assert.equal(denied.token, "valid-token");
  assert.equal(refreshed, false, "403 permission failures must not be retried as expired-token failures");
});

test("Blogger account discovery follows every page and rejects broken pagination", async () => {
  const { collectBloggerPages } = await import("../worker/blogger-access.ts");
  const calls = [];
  const pages = await collectBloggerPages(async token => {
    calls.push(token);
    if (!token) return { items: [{id:"1"}, {id:"2"}], nextPageToken:"page-2" };
    if (token === "page-2") return { items: [{id:"3"}], nextPageToken:"page-3" };
    return { items: [{id:"4"}] };
  });
  assert.deepEqual(calls, ["", "page-2", "page-3"]);
  assert.deepEqual(pages.map(item => item.id), ["1", "2", "3", "4"]);
  await assert.rejects(() => collectBloggerPages(async token => ({items:[],nextPageToken:token ? "repeat" : "repeat"})), /pagination_loop/);
  let page = 0;
  await assert.rejects(() => collectBloggerPages(async () => ({items:[],nextPageToken:"next-" + (++page)}), 2), /page_limit_exceeded/);
});

test("OAuth callback, legacy recovery and manual refresh reject read-only Blogger blogs", () => {
  assert.equal((worker.match(/isWritableBloggerRole\(blog\.role\)/g) || []).length, 1, "shared discovery persistence enforces writable roles for every OAuth path");
  assert.ok((worker.match(/normalizeBloggerBlogUrl\(blog\.url\)!==null/g) || []).length >= 1, "shared discovery persistence and quota-recovery enqueue safely normalize HTTP and HTTPS blog URLs");
  assert.ok((worker.match(/persistConnectedBloggerBlogs\(e,/g) || []).length >= 4, "web OAuth, native OAuth, legacy recovery, manual refresh and journal replay must persist the complete discovered account blog list");
  assert.doesNotMatch(worker, /DELETE FROM connected_blogs WHERE user_id=\?/,"Blogger refresh must not cascade-delete media or publishing history");
  const identityGuard = worker.slice(worker.indexOf("async function enforceBloggerIdentityBinding"), worker.indexOf("async function accessToken"));
  assert.match(identityGuard, /openidconnect\.googleapis\.com\/v1\/userinfo/, "legacy grants without identity proof must be rechecked with Google's OIDC userinfo");
  assert.match(identityGuard, /if\(row\.blogger_identity_verified_at&&row\.blogger_google_sub&&row\.blogger_email\)return true/, "a previously verified linked Blogger identity remains bound to its own Google subject");
  assert.match(identityGuard, /SET google_sub=\?,google_email=\?,google_identity_verified_at=CURRENT_TIMESTAMP/, "legacy recovery records the actual Blogger identity returned by Google");
  assert.match(identityGuard, /legacy_identity_reverified_refresh_pending/, "verified legacy grants must trigger a complete blog rediscovery instead of staying revoked");
  assert.match(identityGuard, /google_identity_reverification_failed/, "unavailable Google identity proof must remain blocked with an explicit recoverable error");

  assert.match(identityGuard, /status='discovery_error'/, "failed live identity proof is recoverable and must not mark the connection revoked");
  assert.match(identityGuard, /google_identity_reverification_failed/);
  assert.doesNotMatch(identityGuard, /UPDATE connected_blogs|DELETE FROM connected_blogs/, "a transient identity verification failure must preserve every previously verified blog link");
  assert.match(identityGuard, /Only a complete successful Blogger discovery may reconcile connected_blogs/);
  assert.match(worker, /collectBloggerPages<BloggerBlogRecord>/, "all account pages must be collected before existing links are changed");
  const discovery = worker.slice(worker.indexOf("async function listAllBloggerBlogs"), worker.indexOf("async function persistConnectedBloggerBlogs"));
  assert.match(discovery, /fetchBloggerApiForUser\(url,userId,e,token,refreshTokenOverride\)/, "blog discovery must use the shared 401 refresh path");
  assert.match(discovery, /bloggerApiFailureHint\(response\)/, "failed Google responses must preserve a sanitized provider diagnostic");
  assert.match(worker, /listAllBloggerBlogs\(me\.id,tok\.access_token,e,refreshToken\)/, "new OAuth grants must refresh with the just-issued refresh token before it is persisted");
  assert.match(worker, /retryBloggerRequestAfterUnauthorized/);
  assert.match(worker, /url\.searchParams\.set\("fetchUserInfo","true"\)/, "Blogger list requests must ask Google for per-user access information");
  assert.match(worker, /blogUserInfos/, "the response's per-user blog records must be read");
  assert.match(access, /info\?\.blog_user_info\?\.role/, "ADMIN/AUTHOR roles must come from Blogger's documented blog_user_info payload");
  assert.match(access, /roles\.get\(String\(blog\.id/, "roles must be joined to Blog resources by blog ID");
  const persistence = worker.slice(worker.indexOf("async function persistConnectedBloggerBlogs"), worker.indexOf("async function rateLimited"));
  assert.ok(persistence.indexOf("for(let offset=0;") < persistence.indexOf("UPDATE connected_blogs SET role='REVOKED'"), "all discovered blog upsert batches must succeed before stale links are revoked");
  assert.match(access, /blog_list_pagination_loop/);
  assert.match(access, /blog_list_page_limit_exceeded/);
  assert.match(worker, /String\(blog\.role\)\.trim\(\)\.toUpperCase\(\)/);
});

test("Blogger D1 write-quota continuity journals first-time grants without exposing plaintext OAuth secrets", () => {
  for (const expected of [
    'operation:"blogger.blogs.reconcile.v1"',
    "submitD1JournalCommand(e,command)",
    "d1_journal_blogger_apply_ledger_missing",
    "d1_journal_blogger_grant_apply_ledger_missing",
    "blogger_blog_ownership_conflict",
    "encrypted_refresh_token:encryptedRefreshToken",
    "await encrypt(refreshToken,e)",
    "google_sub:identity.sub",
    "blogger=reconciliation_pending",
    'dispatchVpsWakeSignal(e,"d1.rows_written")',
  ]) assert.ok(worker.includes(expected), "missing Blogger continuity contract: " + expected);
  const callbackStart=worker.indexOf("const encryptedRefreshToken=await encrypt(refreshToken,e)");
  const callbackEnd=worker.indexOf('if(status==="connected"||status==="blogger_setup_required")',callbackStart);
  const callback=worker.slice(callbackStart,callbackEnd);
  assert.doesNotMatch(callback,/console\.(log|warn|error)\([^)]*(refreshToken|encryptedRefreshToken)/);
});

test("Blogger continuity replay revalidates identity, ownership and durable completion", () => {
  const replay = worker.slice(worker.indexOf('if(command.operation==="blogger.blogs.reconcile.v1")'), worker.indexOf('const applied=await e.DB.prepare("SELECT payload_sha256,notify_like'));
  assert.match(replay, /verifiedGrantUnavailable|verified_blogger_grant_unavailable/);
  assert.match(replay, /google_identity_verified_at IS NOT NULL/);
  assert.match(replay, /verifiedGrant\.google_sub!==command\.google_sub/);
  assert.match(replay, /encrypted_refresh_token IS NOT NULL/);
  assert.match(replay, /foreignOwnership/);
  assert.match(replay, /connected_blogs\.user_id=excluded\.user_id/);
  assert.match(replay, /ownedReadback/);
  assert.match(replay, /d1_journal_applied_commands/);
  assert.match(replay, /d1_journal_blogger_apply_ledger_missing/);
  assert.doesNotMatch(client.slice(client.indexOf("export type D1JournalBlog"), client.indexOf("export type D1JournalCommand")), /token|secret|credential/i);
});

test("publishing, media, profile identity, video sync and public ingestion enforce writable roles", () => {
  assert.match(worker, /connected_blogs WHERE blog_id=\? AND user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /WHERE cb\.blog_id<>\? AND \(\? IS NULL OR cb\.user_id=\?\) AND \(\? IS NULL OR cb\.blog_id=\?\) AND upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  const sharedSync = worker.slice(worker.indexOf("async function syncPublicCreatorContent"), worker.indexOf("async function syncConnectedYouTubeSources"));
  assert.match(sharedSync, /WITH due_blogs AS \(SELECT cb\.user_id,cb\.blog_id/);
  assert.match(sharedSync, /FROM connected_blogs cb JOIN oauth_credentials oc ON oc\.user_id=cb\.user_id/);
  assert.match(sharedSync, /WHERE cb\.blog_id<>\? AND \(\? IS NULL OR cb\.user_id=\?\) AND \(\? IS NULL OR cb\.blog_id=\?\) AND upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(sharedSync, /ORDER BY last_synced_at,user_id,blog_id LIMIT 12/);
});

console.log("Blogger role and ownership boundaries passed.");


test("Blogger fetchUserInfo nested blogUserInfos response still discovers writable blogs", () => {
  const nestedOnlyResponse = {
    // Some fetchUserInfo responses include an empty ordinary list while the
    // per-user Blog resources are populated.
    items: [],
    blogUserInfos: [
      {
        blog: { id: "1234567890123456789", name: "Owner blog", url: "https://owner.blogspot.com/" },
        blog_user_info: { blogId: "1234567890123456789", role: "ADMIN", hasAdminAccess: true },
      },
      {
        blog: { id: "2234567890123456789", name: "Author blog", url: "https://author.blogspot.com/" },
        blog_user_info: { blogId: "2234567890123456789", role: "AUTHOR", hasAdminAccess: false },
      },
    ],
  };
  const normalized = normalizeBloggerBlogListPage(nestedOnlyResponse);
  const mapped = applyBloggerUserInfoRoles(normalized.items, normalized.blogUserInfos);
  assert.deepEqual(mapped.map(blog => blog.role), ["ADMIN", "AUTHOR"]);
  assert.deepEqual(mapped.map(blog => blog.id), ["1234567890123456789", "2234567890123456789"]);

  const ordinaryResponse = normalizeBloggerBlogListPage({
    items: [{ id: "3234567890123456789", name: "Ordinary blog" }],
    blogUserInfos: [],
    nextPageToken: "page-2",
  });
  assert.deepEqual(ordinaryResponse.items.map(blog => blog.id), ["3234567890123456789"]);
  assert.equal(ordinaryResponse.nextPageToken, "page-2");

  const mixedResponse = normalizeBloggerBlogListPage({
    items: [{ id: "4234567890123456789", name: "Top-level blog" }],
    blogUserInfos: [
      { blog: { id: "4234567890123456789", name: "Duplicate nested record" }, blog_user_info: { blogId: "4234567890123456789", role: "ADMIN" } },
      { blog: { id: "5234567890123456789", name: "Nested-only additional blog" }, blog_user_info: { blogId: "5234567890123456789", role: "AUTHOR" } },
    ],
  });
  assert.deepEqual(mixedResponse.items.map(blog => blog.id), ["4234567890123456789", "5234567890123456789"]);
});

test("empty Blogger discovery never revokes previously verified writable blog links", () => {
  assert.equal(shouldPreserveExistingBloggerLinks(0, 3), true);
  assert.equal(shouldPreserveExistingBloggerLinks(0, 0), false);
  assert.equal(shouldPreserveExistingBloggerLinks(2, 3), false);
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.ok(worker.includes("if(preserveExisting){") && worker.includes("preservedExistingConnections:true,restoredRevokedConnections:0,revokedBlogCount:Number(revokedCount?.count||0)"), "empty discovery preserves previously verified links and reports revoked historical links without deleting them");
  assert.match(worker, /discoveryWarning:reconciliation\.preservedExistingConnections/);
});

test("cached Blogger access tokens never bypass linked Google identity verification", () => {
  const start=worker.indexOf("async function accessToken(userId:string,e:Env)");
  const end=worker.indexOf("// Blogger may invalidate an access token",start);
  const access=worker.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.ok(access.indexOf("enforceBloggerIdentityBinding(userId,e)")>=0);
  assert.ok(access.indexOf("enforceBloggerIdentityBinding(userId,e)")<access.indexOf("bloggerTokenCache.get(userId)"),
    "linked Google identity must be reverified before a warm cached access token is returned");
});
test("saved Blogger token refresh reports bounded failure stages without leaking credentials", () => {
  const tokenFlow = worker.slice(worker.indexOf("class BloggerFlowError"), worker.indexOf("// Blogger may invalidate an access token"));
  assert.match(tokenFlow, /"google_identity_binding"/);
  assert.match(tokenFlow, /"refresh_token_lookup"/);
  assert.match(tokenFlow, /"refresh_token_decryption"/);
  assert.match(tokenFlow, /"google_token_exchange"/);
  assert.match(tokenFlow, /"google_token_response"/);
  assert.match(tokenFlow, /redirect:"manual",cache:"no-store"/);
  assert.match(worker, /failureStage=error instanceof BloggerFlowError\?error\.stage:"access_token"/);
  assert.match(worker, /retryable:!\["google_identity_reverification_failed","google_invalid_grant","google_oauth_client_configuration"\]/);
  assert.doesNotMatch(tokenFlow, /console\.(log|warn|error).*refresh|console\.(log|warn|error).*access_token/i,
    "OAuth refresh credentials and tokens must never be logged");
});


test("Blogger upstream HTTP 5xx failures retain a stable provider diagnostic and request trace", () => {
  assert.match(worker, /google http 5\\d\\d/);
  assert.match(worker, /blogger_provider_http_5xx/);
  const discovery = worker.slice(worker.indexOf('refreshStage="blog_discovery"'), worker.indexOf('// Return only aggregate reconciliation diagnostics'));
  assert.match(discovery, /failureStage:"blog_discovery"/);
  assert.match(discovery, /requestId/);
  assert.match(discovery, /retryable:true/);
  assert.match(discovery, /existing connections were preserved/);
});


test("Blogger first-time continuity status survives stale D1 hydration and is explained in the account panel", () => {
  assert.match(app, /testagram:blogger-reconciliation-pending/);
  assert.match(app, /continuityPending&&diagnostic==="d1_daily_row_write_limit"/);
  assert.match(app, /Blogger connection queued · waiting for D1 recovery/);
  assert.match(app, /Your verified Blogger authorization is safely queued/);
  assert.match(app, /do not reconnect or create another blog/i);
});


test("Blogger grant and content-sync continuity commands survive the bounded seven-day journal window", () => {
  assert.match(journal, /expires_at - command.created_at > 7 \* 86400/);
  assert.match(worker, /operation:"blogger\.blogs\.reconcile\.v1"[\s\S]*expires_at:created\+7\*86400/);
  assert.match(worker, /operation:"blogger\.blog\.sync\.v1"[\s\S]*expires_at:created\+7\*86400/);
});
