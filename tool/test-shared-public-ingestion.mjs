import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const client=readFileSync(new URL("../src/blogger.ts",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const memberPages=readFileSync(new URL("../src/member-pages.tsx",import.meta.url),"utf8");
const explore=readFileSync(new URL("../src/explore-studio.tsx",import.meta.url),"utf8");
const schema=readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8");

assert.match(app,/const API_BASE="https:\/\/api\.blueski\.top";/,"All production profile, authentication and Blogger requests must use the canonical Blueski Worker origin.");
assert.doesNotMatch(app,/import\.meta\.env\.VITE_FLIXNET_API_URL|https:\/\/api\.flixnet\.testagram\.site/,"No executable legacy API override or retired production API origin may remain in the frontend.");
const migration=readFileSync(new URL("../worker/migrations/20261211_shared_public_ingestion_topics.sql",import.meta.url),"utf8");
const deploy=readFileSync(new URL("../.github/workflows/deploy-worker.yml",import.meta.url),"utf8");
const packageManifest=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const packageLock=JSON.parse(readFileSync(new URL("../package-lock.json",import.meta.url),"utf8"));

const manual=worker.slice(worker.indexOf('if(p==="/api/videos/sync"'),worker.indexOf('if(p==="/api/public/videos"'));
const scheduled=worker.slice(worker.indexOf('async function syncPublicCreatorContent'),worker.indexOf('export default'));
assert.ok(manual.includes("syncPublicCreatorContent(e,me.id,true)")&&scheduled.includes('set("orderBy","updated")'),"manual and scheduled ingestion must share the same Blogger update-ordered engine");
assert.equal((scheduled.match(/set\("orderBy","updated"\)/g)||[]).length,1,"scheduled sync must request Blogger update ordering");
assert.ok(manual.includes("syncPublicCreatorContent(e,me.id,true)")&&!manual.includes("blogger_video_sync_state")&&scheduled.includes('page_token=NULL,completed=0')&&scheduled.includes('crawl_started_at=excluded.crawl_started_at'),"manual refresh delegates cursor ownership to the shared engine and expired cursors restart full reconciliation safely");
assert.ok(!manual.includes('pagination cursor did not advance')&&scheduled.includes('pagination cursor did not advance')&&manual.includes("syncPublicCreatorContent(e,me.id,true)")&&scheduled.includes('state.completed=0')&&scheduled.includes('continueFullCrawl?0:1'),"manual refresh reuses the scheduler's guarded pagination engine and each scheduled invocation advances at most one Blogger page");
assert.ok(scheduled.includes("state.last_synced_at<datetime('now','-5 minutes')")&&scheduled.includes("datetime(state.crawl_started_at)<datetime('now','-1 day')")&&scheduled.includes("const incrementalPoll=!!state?.completed&&!fullCrawlDue"),"scheduled ingestion polls recent Blogger updates every five minutes and retains a daily full reconciliation crawl");
assert.ok(scheduled.includes("forceRefresh=false")&&scheduled.includes("(?=1 OR ?=1 OR EXISTS(SELECT 1 FROM blogger_websub_subscriptions")&&scheduled.includes("COALESCE(privacy.is_private,0)=0")&&scheduled.includes("forceRefresh?1:0")&&scheduled.includes("fullCrawlDue=!state||state.full_crawl_due===1||forceRefresh"),"member-triggered Reels refresh can force and resume a bounded full Blogger crawl without bypassing lease or retry gates");
assert.ok(scheduled.includes("CASE WHEN completed=0 OR page_token IS NOT NULL OR crawl_started_at IS NULL OR datetime(crawl_started_at)<datetime('now','-1 day')"),"stale or inconsistent completed cursors force a full reconciliation crawl using normalized SQLite timestamps");
assert.ok(scheduled.includes('state?.crawl_started_at?String(state?.page_token||""):""'),"only cursors carrying the scheduled full-crawl marker may resume; legacy video-sync cursors restart from page one");
assert.ok(scheduled.includes("LEFT JOIN member_profile_controls privacy")&&scheduled.includes("COALESCE(privacy.is_private,0)=1")&&scheduled.includes("COALESCE(state.last_synced_at,'')<datetime('now','-1 day')"),"private creator profiles are reconciled on a daily cadence rather than consuming every five-minute ingestion slot");
assert.ok(scheduled.includes("if(!incrementalPoll&&!nextToken)")&&scheduled.includes("const continueFullCrawl=!incrementalPoll&&!!nextToken")&&scheduled.includes("storedFullCrawlAt=incrementalPoll?lastFullCrawlAt:crawlStartedAt"),"incremental polls never delete older indexed posts or overwrite the last full-crawl marker");
assert.ok(scheduled.includes("failure_count=MIN(failure_count+1,10)")&&scheduled.includes("retry_after=datetime('now','+'||MIN(900,15*(1 << MIN(failure_count,6)))||' seconds')")&&scheduled.includes("WHERE user_id=? AND blog_id=? AND lease_token=?")&&!scheduled.includes("page_token=NULL,completed=0,last_synced_at=CURRENT_TIMESTAMP,crawl_started_at=NULL"),"transient sync failures preserve their page cursor and full-crawl marker, release only the current lease, and retry with bounded exponential backoff");
assert.ok(worker.includes('source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP')===false,"the Worker must not declare database columns inside application source");
assert.ok(schema.includes('source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP'),"fresh D1 schemas must store Blogger modification timestamps");
assert.ok(migration.includes('ALTER TABLE blogger_public_posts ADD COLUMN source_updated_at TEXT;')&&migration.includes('UPDATE blogger_public_posts SET source_updated_at=published_at')&&migration.includes('idx_blogger_public_posts_source_updated'),"existing D1 databases must receive and backfill the modification timestamp");
assert.ok(worker.includes('p.source_updated_at')&&worker.includes('updated:{$t:String(row.source_updated_at||row.published_at)}'),"public post and video responses must expose the real Blogger updated timestamp");
assert.ok(worker.includes('if(p==="/api/public/topics"&&r.method==="GET")')&&worker.includes('JOIN json_each(CASE WHEN json_valid(p.labels_json)')&&worker.includes('COALESCE(c.is_private,0)=0')&&worker.includes('GROUP BY lower(topic) ORDER BY recent DESC'),"public topic trends must aggregate the whole privacy-filtered shared inventory");
assert.ok(client.includes('/api/public/posts?maxResults=')&&client.includes('/api/public/videos?maxResults='),"Home/Posts/Explore and Reels must consume the same shared public inventory with a video-only view");
assert.match(client,/error\?: unknown; code\?: string; message\?: string/,"the public feed client must accept untrusted Worker error payloads safely");
assert.match(client,/function publicFeedErrorMessage\(payload:BloggerFeed\|undefined,fallback:string\):string/,"shared feed and video errors must use one typed Worker error-envelope parser");
assert.match(client,/publicFeedErrorMessage\(payload,"Testagram posts are temporarily unavailable\."\)/,"post feed must preserve Worker diagnostic text");
assert.match(client,/publicFeedErrorMessage\(payload,"Public videos are temporarily unavailable\."\)/,"video feed must preserve Worker diagnostic text");
assert.ok(client.includes('throw error;') && client.includes("refusing to substitute a single Blogger account"),"shared-feed failures must fail closed rather than silently substituting a single Blogger account");
assert.ok(app.includes('fetch(API_BASE+"/api/public/topics"')&&app.includes('publicTopicTrends.map(topic=>topic.tag)'),"Explore topic organization must use platform-wide topic counts, not only loaded-page labels");
assert.match(app, /<ExploreStudio\b[^>]*posts=\{explorePosts\}/, "Explore must receive the unified Blogger/Fediverse posts and its API context");
assert.ok(explore.includes("rankSocialFeed")&&explore.includes("maxPerAuthor: 2")&&explore.includes("maxPerTopic: 4"),"Explore For You must use creator and topic diversity ranking");
assert.ok(app.includes("rankVideoFeed(items,{mode:videoFeedMode")&&app.includes("rankVideoTopics(videoCandidates")&&app.includes("followedAuthors:followingProfiles"),"Reels must apply the shared creator-aware ranking and topic ordering while Following remains scoped to followed creators");
assert.ok(app.includes('rankSocialFeed(feedEligibleEntries.map(entry=>')&&app.includes('interleaveResurfacedFeed(ranked')&&app.includes('maxPerAuthor:2,maxPerTopic:4')&&!app.includes("maxPerSource:6"),"Home uses personalized creator/topic ranking and resurfacing without provider-based slot quotas");
assert.ok(deploy.includes('npm run test:shared-public-ingestion')&&deploy.includes('npm run typecheck')&&deploy.includes('20261211_shared_public_ingestion_topics.sql')&&deploy.includes('idx_blogger_public_posts_source_updated'),"the Worker deployment workflow must upgrade and verify the shared-ingestion timestamp index");
assert.ok(deploy.includes("20261211_public_post_last_seen.sql")&&deploy.includes("20261211_public_sync_crawl_marker.sql")&&readFileSync(new URL("../package.json",import.meta.url),"utf8").includes("20261211_public_sync_crawl_marker.sql"),"both production deployment and db:init must install the complete full-crawl reconciliation schema");
assert.ok(deploy.includes("20261218_blogger_sync_lease_retry.sql")&&JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).scripts["db:init"].includes("20261218_blogger_sync_lease_retry.sql"),"production deployment and db:init must install the Blogger lease/backoff schema before the Worker uses it");

const meRoute=worker.slice(worker.indexOf('if(p==="/api/me")'),worker.indexOf('if(p==="/api/videos/sync"'));
const creatorSync=worker.slice(worker.indexOf("async function syncPublicCreatorContent"),worker.indexOf("export default"));
const ownedDestinationChecks=(worker.match(/SELECT blog_id FROM connected_blogs WHERE blog_id=\? AND user_id=\? AND blog_id<>\? AND upper\(role\) IN \(\x27ADMIN\x27,\x27AUTHOR\x27\)/g)||[]).length;
assert.ok(worker.includes("function platformBloggerBlogId(e:Env)")&&!meRoute.includes("configuredPreferredBlogId"),"the platform Blogger blog must never become a user's implicit publishing destination");
assert.ok(meRoute.includes("blog_id<>? AND upper(role) IN ('ADMIN','AUTHOR') ORDER BY name,blog_id")&&meRoute.includes("const preferredBlogId=String((blogs.results||[])[0]?.blog_id||\"\")"),"the account panel must expose only the user's own non-platform blogs and choose from that owned list");
assert.ok(!meRoute.includes("DELETE FROM connected_blogs")&&!meRoute.includes("ON CONFLICT(user_id) DO UPDATE SET status="),"the account read endpoint must not mutate Blogger connections or onboarding state on every request");
assert.ok(meRoute.includes("resolvedOnboardingStatus")&&meRoute.includes("bloggerGrant"),"the account endpoint must derive stale central-blog-only onboarding state from actual member-owned blogs and OAuth authorization");
assert.ok(worker.includes('const googleUser=await e.DB.prepare("SELECT id FROM users WHERE google_sub=?")')&&worker.includes('const existingUser=Boolean(googleUser||passwordUser)')&&worker.includes('if(!existingUser){')&&worker.includes('await notifyBloggerOnboarding(e,id,"blogger_onboarding")')&&worker.includes('existingUser?e.APP_ORIGIN+e.APP_BASE_PATH+"?connected=1":e.APP_ORIGIN+e.APP_BASE_PATH+"?welcome=1"')&&!worker.includes('existingUser?e.APP_ORIGIN+e.APP_BASE_PATH+"?connected=1":new URL("/auth/blogger/start",r.url).toString()'),"new Testagram identities receive a welcome prompt and optional Blogger onboarding notification without being forced into Blogger OAuth");
assert.ok(app.includes('needsBloggerPrompt=onboardingReturn.searchParams.get("welcome")==="1"||onboardingReturn.searchParams.has("blogger")')&&app.includes("setAccountOpen(true)")&&app.includes('onboardingReturn.searchParams.delete("welcome")'),"first-login members and members returning from Blogger OAuth are prompted without interrupting existing signed-in members");
const bloggerSettings=readFileSync(new URL("../src/BloggerConnectionSettings.tsx",import.meta.url),"utf8");
const setupBranchStart=bloggerSettings.indexOf(':status.status==="blogger_setup_required"?<>'),discoveryBranchStart=bloggerSettings.indexOf(':status.status==="discovery_error"?<>',setupBranchStart);const createBlogCta=bloggerSettings.indexOf("Create a Blogger blog");assert.ok(bloggerSettings.includes("Blogger integration (optional)")&&bloggerSettings.includes("Check my existing Blogger blogs")&&bloggerSettings.includes("Reconnect the Google account that owns my existing blogs")&&bloggerSettings.includes("Check Blogger for existing blogs")&&bloggerSettings.includes("Testagram works without Blogger")&&!bloggerSettings.includes("Create a Blogger blog")&&bloggerSettings.includes("Do not create another blog if you already own one."),"Blogger recovery must stay optional and must not prompt duplicate blog creation when existing blogs may already belong to the member");
assert.ok(bloggerSettings.includes("It will not publish through a shared Testagram blog.")&&bloggerSettings.includes("It can be different from your Testagram sign-in."),"Blogger settings must preserve per-member ownership while supporting a separately linked Google account");
assert.ok(bloggerSettings.includes("legacy_identity_reverified_refresh_pending")&&bloggerSettings.includes("Blogger connection handling has been updated."),"legacy Blogger identity and redirect failures must show safe recovery guidance rather than raw runtime errors");
assert.ok(app.includes("nativeTextPublishingAvailable")&&app.includes("Ready to publish directly on Testagram")&&app.includes("Blogger is optional. Supported text posts publish directly to Testagram")&&app.includes('(!hasValidDraftBlog&&!(nativeTextPublishingAvailable&&draftType==="post"'),"supported native text posts must publish without Blogger while Blogger-backed media and drafts remain provider-gated");
assert.ok(app.includes('response.status===409&&data.onboardingStatus==="authorization_required"')&&app.includes('window.location.assign(API_BASE+"/auth/blogger/start")'),"a revoked Blogger grant discovered during refresh must resume the same-account Google authorization flow");
assert.ok(worker.includes("notifyBloggerOnboarding")&&worker.includes('if(status==="blogger_setup_required")await notifyBloggerOnboarding(e,me.id,"blogger_setup_required")'),"members with no Blogger blogs must receive an idempotent onboarding notice without blocking native Testagram use");
assert.ok(worker.includes("nativeTextPublishing:true")&&worker.includes('if(p==="/api/posts"&&r.method==="POST")')&&worker.includes('(payload as Record<string,unknown>).provider==="testagram"'),"the central API must advertise and authenticate the native Testagram text-publishing route");
assert.equal((worker.match(/blog.id!==platformBlogId/g)||[]).length,1,"the shared account-blog persistence filter must exclude the platform Blogger blog for OAuth, recovery and refresh");
assert.ok(ownedDestinationChecks>=9,"all active member-owned publishing, media upload, draft synchronization and Blogger settings paths must re-check user ownership and reject the platform blog");
assert.ok(!worker.includes("deliverFederatedImageToBlogger")&&!worker.includes("dispatchFederatedMediaImportJobs"),"remote Fediverse media must never be re-hosted through member Blogger uploads");
assert.ok(creatorSync.includes("cb.blog_id<>?")&&creatorSync.includes("PARTITION BY cb.user_id")&&creatorSync.includes("creator_rank<=4")&&creatorSync.includes("LIMIT 12")&&creatorSync.includes("onlyUserId||null"),"scheduled shared ingestion must fairly process up to four blogs per creator and twelve globally per tick, with an immediate member-scoped refresh path, while excluding the platform Blogger account");
assert.ok(worker.includes("syncPublicCreatorContent(e,me.id,true)")&&worker.includes("syncQueued:!!owned"),"successful Blogger authorization and explicit blog refresh must queue immediate ingestion for that member instead of waiting for the next global cron tick");
assert.ok(manual.includes("syncPublicCreatorContent(e,me.id,true)")&&scheduled.includes("blog_id<>?")&&scheduled.includes("platformBloggerBlogId(e)"),"manual and scheduled sync must share the member-owned blog filter and never scan the platform Blogger account");
assert.equal(packageLock.packages[""].dependencies["@testagram/federation"],packageManifest.dependencies["@testagram/federation"],"the root package manifest and lockfile must resolve Federation to the same immutable revision");
assert.equal(packageLock.packages["node_modules/@testagram/federation"].resolved,packageManifest.dependencies["@testagram/federation"],"the installed Federation package must match the exact immutable source revision declared by the application");

const publicPostsRoute=worker.slice(worker.indexOf('if(p==="/api/public/posts"'),worker.indexOf('if(p==="/api/public/feed"'));
const publicBackfill=worker.slice(worker.indexOf("const publicPostsBackfills=new Map"),worker.indexOf("const publicVideoIndexRepairs=new Map"));
assert.ok(publicBackfill.includes("publicPostsBackfills=new Map")&&publicBackfill.includes("ctx.waitUntil(task)")&&publicBackfill.includes("accessToken(row.owner_id,e)")&&publicBackfill.includes("undefined,8000"),"legacy per-member Blogger backfill remains bounded, coalesced and scheduled as background work");
assert.ok(publicPostsRoute.includes("schedulePublicPostsBackfill(r,e,ctx)")&&!publicPostsRoute.includes("await accessToken(")&&!publicPostsRoute.includes("AbortSignal.timeout(8000)")&&!publicPostsRoute.includes("for(let offset="),"cold public timeline requests must not wait for OAuth refreshes or per-post Blogger API backfill");

// The mutable feed may use an internal generation-keyed Worker cache only
// after reading the durable D1 generation. The external response must always
// remain no-store; an internal Cache API hit is not a Worker-request bypass.
const generationRead=publicPostsRoute.indexOf("SELECT revision FROM blogger_public_feed_revision WHERE id=1");
const generationLookup=publicPostsRoute.indexOf("caches.default.match(generationCacheKey)");
assert.ok(generationRead>=0&&generationLookup>generationRead,"D1 generation must be read before any internal cache lookup.");
assert.match(publicPostsRoute,/cacheUrl\.searchParams\.set\("generation",String\(generation\)\)/,"Internal feed cache keys must be generation-scoped.");
assert.match(publicPostsRoute,/cacheUrl\.searchParams\.set\("maxResults",String\(maxResults\)\)/,"Feed page size must be part of the internal cache key.");
assert.match(publicPostsRoute,/cacheUrl\.searchParams\.set\("startIndex",String\(startIndex\)\)/,"Feed pagination must be part of the internal cache key.");
assert.match(publicPostsRoute,/"cache-control":"no-store"/,"The Worker must prohibit browser/proxy caching of mutable feed pages.");
assert.match(publicPostsRoute,/"cloudflare-cdn-cache-control":"no-store"/,"The CDN must not retain mutable feed pages.");
assert.match(publicPostsRoute,/x-testagram-cache":"GENERATION_HIT"/,"Internal cache hits must be visible as diagnostics, not misreported as CDN bypass.");
assert.match(publicPostsRoute,/x-testagram-cache":cacheState/,"Miss and bypass outcomes must be reported separately.");
assert.match(publicPostsRoute,/cacheState="GENERATION_MISS"/,"A populated internal generation cache must report a miss accurately.");
assert.match(publicPostsRoute,/GENERATION_BYPASS_OVERSIZE/,"Oversized pages must bypass internal cache storage.");
assert.doesNotMatch(publicPostsRoute,/cloudflare-cdn-cache-control":"public/,"Mutable post bodies must never be externally shared-cached.");
assert.match(client,/\/api\/public\/posts\?maxResults=.*cache:"no-store"/,"The web client must bypass its browser HTTP cache when reading the shared feed.");
assert.match(app,/page!=="home"&&page!=="posts"\)\|\|posts\.length>0\|\|total>0\|\|error/,"Automatic empty-feed recovery must be limited to empty Home/Posts views.");
assert.ok(app.includes("let active=true,delay=30000,timer:number|undefined;")&&app.includes("timer=window.setTimeout(poll,delay)")&&app.includes("Math.min(delay*2,300000)"),"empty Home/Posts recovery must use bounded exponential backoff instead of a fixed high-frequency Worker poll.");
assert.ok(app.includes('if(!API_BASE||(page!=="home"&&page!=="posts"))return;')&&app.includes("delayMs=changed?15000:Math.min(delayMs*2,300000)")&&app.includes('window.addEventListener("focus",wake)'),"Global Blogger feed revision polling must remain available to every Home/Posts viewer, run foreground-only, back off exponentially and refresh on focus/visibility.");
assert.ok(app.includes("messageRecipient?15000:300000"),"message inbox polling must slow to five minutes when no conversation is open while keeping active-thread updates responsive.");
assert.ok(app.includes("Math.floor(Date.now()/600000)")&&app.includes("document.addEventListener(\"visibilitychange\",syncVisibleMixWindow)")&&!app.includes("setInterval(syncVisibleMixWindow"),"feed remixing must use ten-minute buckets and focus/visibility restoration without a periodic feed request.");
assert.ok(app.includes("document.addEventListener(\"visibilitychange\",onVisible)")&&app.includes("window.addEventListener(\"focus\",onVisible)")&&!app.includes("setInterval(()=>void refreshNotifications")&&!app.includes("setInterval(()=>void refreshPagePosts")&&!app.includes("setInterval(()=>void refreshFromServer"),"notifications, Page posts and account refresh must be event-driven rather than periodic background polling.");
assert.ok(memberPages.includes("window.addEventListener(\"focus\",refresh)")&&memberPages.includes("window.addEventListener(\"focus\",onFocus)")&&!memberPages.includes("window.setInterval"),"member profile surfaces must refresh on focus/visibility without periodic background polling.");
assert.ok(!app.includes("window.setInterval(()=>void refresh(),120000)")&&app.includes("window.addEventListener(\"focus\",onFocus)"),"community feeds must avoid two-minute background polling and refresh on focus.");

assert.match(app,/The public feed index contains <b>\{total\.toLocaleString\(\)\}<\/b> posts/,"An empty rendered feed with a nonzero API total must disclose that entries were filtered after indexing.");
assert.match(app,/No public posts are currently available in this feed\. Testagram is checking again/,"A zero eligible-feed result must not falsely claim the underlying public index is empty.");
assert.match(app,/Reconnect the Google account that owns your blogs in Account settings/,"A revoked or authorization-required Blogger link must expose a recovery action in the empty Home state.");
assert.doesNotMatch(app,/No public posts are indexed yet/,"The eligible feed total must not be described as the raw D1 index count.");

console.log("PASS: shared incremental ingestion, per-user Blogger ownership, central-account exclusion, cursor recovery, global topic aggregation, and consistent Home/Posts/Explore/Reels ranking contracts");



const nativeOwnerResolver = worker.slice(worker.indexOf("async function notifyPostOwner"), worker.indexOf("async function communityQuestionVisibleTo"));
assert.ok(nativeOwnerResolver.includes("FROM blogger_post_owners WHERE post_key=? UNION ALL SELECT owner_id FROM testagram_native_posts WHERE post_key=? AND status='published'"), "native Testagram posts must resolve their Testagram owner for interaction notifications");
assert.ok(nativeOwnerResolver.includes("notifyUser(e,owner.owner_id,actorId,kind,entityKey,eventIdOverride)"), "native post interactions must notify the post owner");
const followsRoute = worker.slice(worker.indexOf('if(p==="/api/follows"&&r.method==="GET")'), worker.indexOf('if(p==="/api/follows"&&(r.method==="POST"||r.method==="DELETE"))'));
assert.ok(followsRoute.includes("FROM follows f LEFT JOIN social_profiles sp ON sp.user_id=f.followed_id"), "native Testagram members must appear in Following even without Blogger profile URLs");
assert.ok(followsRoute.includes("COALESCE(sp.blogger_profile_url,? || '/#/profile?author=' || f.followed_id)"), "native follows must receive a Testagram profile destination");
