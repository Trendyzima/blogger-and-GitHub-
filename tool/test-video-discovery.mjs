import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const client=readFileSync(new URL("../src/blogger.ts",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const classification=readFileSync(new URL("../worker/video-classification.ts",import.meta.url),"utf8");

const syncStart=worker.indexOf('if(p==="/api/videos/sync"');
const feedStart=worker.indexOf('if(p==="/api/public/videos"');
const feedEnd=worker.indexOf('if(p==="/api/public/blogger-video"',feedStart);
assert.ok(syncStart>=0&&feedStart>syncStart&&feedEnd>feedStart,"authenticated sync and public Blogger-only video feed routes must exist");
const sync=worker.slice(syncStart,feedStart),feed=worker.slice(feedStart,feedEnd);
const scheduled=worker.slice(worker.indexOf("async function syncPublicCreatorContent"),worker.indexOf("export default"));
const repairStart=worker.indexOf("function schedulePublicVideoIndexRepair");
const repairEnd=worker.indexOf("type CachedPollCounts",repairStart);
const repair=worker.slice(repairStart,repairEnd);
for(const token of ['current(r,e)','connected_blogs WHERE user_id=?','syncPublicCreatorContent(e,me.id)'])assert.ok(sync.includes(token),`manual sync contract: ${token}`);
for(const token of ['blogInfo.isPrivate===true','const hasVideo=','blogger_post_owners.owner_id=excluded.owner_id','DELETE FROM blogger_post_owners WHERE owner_id=? AND blog_id=?'])assert.ok(scheduled.includes(token),`shared ingestion contract: ${token}`);
assert.ok(scheduled.includes('postsIndexed')&&scheduled.includes('if(hasVideo)indexed++'),"shared creator sync must index every public post while separately counting Blogger videos");
assert.ok(scheduled.includes('blogger_video_sync_state')&&scheduled.includes('state?.page_token')&&scheduled.includes('page_token=NULL,completed=0')&&scheduled.includes('continueFullCrawl?0:1')&&scheduled.includes('creator_rank<=4')&&scheduled.includes('LIMIT 12')&&scheduled.includes('pagination cursor did not advance')&&scheduled.includes('lease_expires_at')&&scheduled.includes('retry_after'),"shared sync must persist fair paginated cursors, leases and retry backoff across bounded runs");
assert.ok(worker.includes('import { isBloggerVideoPost } from "./video-classification"')&&worker.includes('has_video=excluded.has_video')&&worker.includes('has_video,updated_at'),"all video index writes must persist one shared ingestion-time classification");
assert.ok(feed.includes("FROM blogger_public_posts")&&feed.includes("provider:\"blogger\"")&&worker.includes("import { isBloggerVideoPost } from \"./video-classification\"")&&feed.includes("p.has_video=1"),"native video feed must serialize only posts classified by the canonical Blogger-host allowlist at ingestion");
assert.ok(!feed.includes("youtube_public_videos")&&!feed.includes("'youtube' AS provider")&&!feed.includes("https://www.youtube.com/embed/"),"YouTube is not a storage, upload or playback dependency for the native video feed");
assert.ok(feed.includes("p.has_video=1")&&feed.includes("COALESCE(c.is_private,0)=0")&&feed.includes("upper(cb.role) IN ('ADMIN','AUTHOR')"),"public video feed must preserve creator privacy and connected-blog ownership");
assert.ok(feed.includes('"cache-control":"no-store"')&&feed.includes('"cloudflare-cdn-cache-control":"no-store"'),"public Reels inventory must bypass browser and CDN caches so background Blogger indexing appears on the next poll");
assert.ok(feed.includes("p.has_video=1")&&feed.includes("LIMIT ? OFFSET ?")&&feed.includes("openSearch$totalResults")&&!feed.includes("instr(lower(p.content_html)"),"canonical ingestion-time Blogger video classification must drive exact-total pagination, including metadata-only video attachments");
assert.ok(feed.includes("schedulePublicVideoIndexRepair(r,e,ctx)")&&!feed.includes("await accessToken(")&&!feed.includes("AbortSignal.timeout(8000)"),"the public video response must not wait for cross-account Blogger reconciliation");
assert.ok(repair.includes("const missing=await e.DB.prepare")&&repair.includes("JOIN connected_blogs cb ON cb.blog_id=b.blog_id AND cb.user_id=b.owner_id"),"background video discovery must backfill all connected creators, not only the current account");
assert.ok(repair.includes("publicBlogs=new Map<string,Promise<boolean>>()")&&repair.includes("blogInfo?.isPrivate!==true"),"background cross-account backfill must verify each source Blogger blog is public");
assert.ok(repair.includes("String(post.id)!==row.blogger_post_id")&&repair.includes("String(post.url||\"\")!==row.post_key")&&repair.includes("accessToken(row.owner_id,e)")&&repair.includes("ctx.waitUntil(task)"),"background repair must preserve exact post ownership and use each creator's own authorization");
assert.ok(!feed.includes("WHERE p.owner_id=?")&&!feed.includes("current(r,e)"),"public Blogger video feed must not require authentication or be scoped to the viewer");

const bloggerVideoRouteStart=feedEnd;
const bloggerVideoRouteEnd=worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET")',bloggerVideoRouteStart);
const bloggerVideoRoute=worker.slice(bloggerVideoRouteStart,bloggerVideoRouteEnd);
assert.ok(bloggerVideoRoute.includes("verifyBloggerMediaReference(candidate,\"video\",\"auto\",null)")&&bloggerVideoRoute.includes("if(!verified.rangeVerified)continue;")&&bloggerVideoRoute.includes('playerMode:"native"'),"direct Blogger media must pass signature/MIME and byte-range verification before native playback");
assert.ok(bloggerVideoRoute.includes("p.has_video=1")&&bloggerVideoRoute.includes("accessToken(indexed.owner_id,e)")&&bloggerVideoRoute.includes("isBloggerVideoPost(sourcePost)")&&bloggerVideoRoute.includes("sourcePost.attachments")&&bloggerVideoRoute.includes("sourcePost[\"media$content\"]"),"metadata-only media must be revalidated against the exact public Blogger post using its owner grant before trusted direct playback");
assert.ok(bloggerVideoRoute.includes('playerMode:"blogger_native"')&&bloggerVideoRoute.includes("extractBloggerNativeVideoEmbedUrl")&&bloggerVideoRoute.includes("matchAll"),"tokenized Blogger video.g remains the provider-native fallback");
assert.ok(bloggerVideoRoute.includes("JOIN connected_blogs cb ON cb.blog_id=p.blog_id AND cb.user_id=p.owner_id")&&bloggerVideoRoute.includes("COALESCE(c.is_private,0)=0"),"player resolution must require the current connected public owner");
assert.ok(bloggerVideoRoute.includes("blogUrl.origin!==postUrl.origin")&&bloggerVideoRoute.includes('redirect:"manual"')&&bloggerVideoRoute.includes('"cache-control":"no-store"'),"player resolution must stay on the exact connected blog origin and never cache opaque tokens");

assert.ok(classification.includes("www.blogger.com")&&classification.includes("video.g")&&classification.includes("blogger.googleusercontent.com")&&classification.includes("bp.blogspot.com"),"video classification must require Blogger player/CDN hosts");
assert.ok(!classification.includes("youtube.com")&&!classification.includes("player.vimeo.com"),"external video hosts must not be classified as canonical Blogger media");
assert.ok(client.includes("isBloggerNativeVideoUrl")&&client.includes("isBloggerDirectVideoUrl")&&client.includes("isBloggerHostedVideoUrl")&&client.includes("/api/public/blogger-video?postKey=")&&client.includes("parseFeedEntries"),"web client must resolve direct and tokenized Blogger playback URLs");
const resolver=client.slice(client.indexOf("async function parseFeedEntries"),client.indexOf("export function parseEntry"));
assert.ok(resolver.includes("resolveVideoSources")&&!resolver.includes("hasBloggerVideoMarkup(post.html)")&&resolver.includes("isBloggerHostedVideoUrl(post.video)"),"the dedicated Reels inventory must resolve playback for every indexed Blogger video, including posts whose video URL is stored in Blogger metadata rather than HTML markup");
assert.ok(client.includes('data.playerMode==="native"&&data.rangeVerified===true')&&client.includes('data.playerMode==="blogger_native"'),"web client must distinguish native range-playable media from Blogger's opaque native player");
assert.ok(client.includes('post.provider==="blogger"&&isBloggerHostedVideoUrl(post.video)'),"Reels must filter out external provider URLs in both primary and fallback inventories");

const cacheInvalidation=worker.slice(worker.indexOf("async function invalidateBloggerPublicPostsCache"),worker.indexOf("type CachedPollCounts"));
const publicPostsRoute=worker.slice(worker.indexOf('if(p==="/api/public/posts"'),worker.indexOf('if(p==="/api/public/feed"'));
assert.ok(cacheInvalidation.includes('"__testagram_public_posts","v3"')&&!publicPostsRoute.includes("cache.match(")&&!publicPostsRoute.includes("cache.put(")&&publicPostsRoute.includes('"cache-control":"no-store"')&&publicPostsRoute.includes('"cloudflare-cdn-cache-control":"no-store"'),"the mutable D1 public feed must bypass cached generations entirely; the invalidator remains only to clean legacy cache entries");
const schema=readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8");
const migration=readFileSync(new URL("../worker/migrations/20261211_indexed_public_video_classification.sql",import.meta.url),"utf8");
assert.ok(schema.includes('has_video INTEGER NOT NULL DEFAULT 0')&&schema.includes('source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP')&&migration.includes('ADD COLUMN has_video')&&migration.includes('UPDATE blogger_public_posts')&&migration.includes('idx_blogger_public_posts_video_feed'),"fresh and existing D1 databases must receive indexed video classification");

const sharedBatch=client.slice(client.indexOf("export async function loadBloggerFeedBatch"),client.indexOf("export async function loadPublicPosts("));
assert.ok(sharedBatch.includes("loadTestagramPostsPage(safeSize,safeStart,apiBase)")&&sharedBatch.includes("refusing to substitute a single Blogger account.")&&!sharedBatch.includes("loadBloggerFeedPage"),"Home and Posts must use the shared all-creator inventory without a single-blog fallback");
const videoClient=client.slice(client.indexOf("export async function loadBloggerVideoFeedBatch"),client.indexOf("export async function loadBloggerFeedBatch"));
assert.ok(videoClient.includes("Unified member-owned video discovery requires the Testagram API")&&videoClient.includes("loadTestagramPostsPage(fallbackPageSize,safeStart,base,true)")&&videoClient.includes('post.provider==="blogger"'),"Reels must use the shared all-creator index and only Blogger-hosted media, with video resolution opt-in");
assert.ok(app.includes('"/api/videos/sync"')&&app.includes("loadBloggerVideoFeedBatch(30,1,API_BASE)"),"opening Reels must sync the signed-in creator and load the dedicated Blogger feed");
assert.ok(app.includes("const canRefreshOwnBlogs=")&&app.includes("accountUser?.bloggerIds?.length")&&app.includes("On-demand member Blogger video discovery deferred"),"an empty Reels inventory must trigger a bounded owner-scoped sync without changing authentication");
assert.ok(app.includes("for(let attempt=0;attempt<3;attempt++)")&&app.includes("applyVideoPage(refreshed)")&&!app.includes("syncResult.syncQueued"),"Reels must reload its dedicated inventory after owner sync even when no blogs are newly due");
assert.ok(app.includes("videoFeedCursor")&&app.includes("Load more videos"),"Reels pagination must use an independent video-only cursor");

const scheduledStart=worker.indexOf("async function syncPublicCreatorContent");
const scheduledEnd=worker.indexOf("\nexport default",scheduledStart);
const scheduledEngine=worker.slice(scheduledStart,scheduledEnd);
assert.ok(scheduledStart>=0&&scheduledEnd>scheduledStart&&worker.includes("LIMIT 4")&&worker.includes("ctx.waitUntil(syncPublicCreatorContent(e)"),"scheduled indexing must reconcile all connected creators");
assert.ok(scheduled.includes('endpoint.searchParams.set("status","live")')&&scheduled.includes('endpoint.searchParams.set("maxResults","250")')&&scheduled.includes("blogger_public_posts")&&scheduled.includes("blogger_post_owners"),"scheduled ingestion must index live public Blogger posts");
assert.ok(scheduled.includes("postsIndexed++")&&scheduled.includes("has_video")&&scheduled.includes("source_updated_at")&&scheduled.includes("blogInfo.isPrivate===true"),"scheduled indexing must preserve video classification and privacy");
const deployWorkerSmoke=readFileSync(new URL("../.github/workflows/deploy-worker.yml",import.meta.url),"utf8");
assert.ok(deployWorkerSmoke.includes('request("/api/public/videos?maxResults=5&startIndex=1"')&&deployWorkerSmoke.includes("Public Reels endpoint must exist without authentication"),"production smoke tests must verify the public Blogger video endpoint");
assert.ok(deployWorkerSmoke.includes("Every public Reels item must include its canonical ID")&&deployWorkerSmoke.includes("must not expose internal ownership or credential fields"),"production smoke tests must verify safe public responses");
assert.ok(deployWorkerSmoke.includes('request("/api/public/videos?maxResults=5&startIndex=6"')&&deployWorkerSmoke.includes("must not repeat an item across adjacent pages"),"production smoke tests must verify stable pagination");
assert.ok(deployWorkerSmoke.includes("20261211_indexed_public_video_classification.sql")&&deployWorkerSmoke.includes("SELECT page_token,completed,last_synced_at FROM blogger_video_sync_state"),"deployment must apply and verify the video index schema");
console.log("PASS: Blogger-only native video discovery, verified playback resolution, privacy-safe cross-creator indexing and Reels integration");
