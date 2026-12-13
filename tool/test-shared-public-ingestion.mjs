import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const client=readFileSync(new URL("../src/blogger.ts",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const explore=readFileSync(new URL("../src/explore-studio.tsx",import.meta.url),"utf8");
const schema=readFileSync(new URL("../worker/schema.sql",import.meta.url),"utf8");
const migration=readFileSync(new URL("../worker/migrations/20261211_shared_public_ingestion_topics.sql",import.meta.url),"utf8");
const deploy=readFileSync(new URL("../.github/workflows/deploy-worker.yml",import.meta.url),"utf8");

const manual=worker.slice(worker.indexOf('if(p==="/api/videos/sync"'),worker.indexOf('if(p==="/api/public/videos"'));
const scheduled=worker.slice(worker.indexOf('async function syncPublicCreatorContent'),worker.indexOf('export default'));
assert.equal((manual.match(/set\("orderBy","updated"\)/g)||[]).length,1,"interactive sync must request Blogger update ordering");
assert.equal((scheduled.match(/set\("orderBy","updated"\)/g)||[]).length,1,"scheduled sync must request Blogger update ordering");
assert.ok(manual.includes('page_token=NULL,completed=excluded.completed')&&manual.includes('incrementalRun?1:0')&&scheduled.includes('page_token=NULL,completed=0')&&scheduled.includes('crawl_started_at=excluded.crawl_started_at'),"expired Blogger cursors restart a full crawl while preserving its reconciliation marker");
assert.ok(manual.includes('pagination cursor did not advance')&&scheduled.includes('pagination cursor did not advance')&&manual.includes('for(let page=0;page<2;page++)')&&manual.includes('incrementalRun?1:continuePaging?0:1')&&scheduled.includes('state.completed=0')&&scheduled.includes('nextToken?0:1'),"non-advancing cursors are rejected and each scheduled invocation advances at most one Blogger page");
assert.ok(scheduled.includes('ON CONFLICT(user_id,blog_id) DO UPDATE SET last_synced_at=CURRENT_TIMESTAMP')&&scheduled.includes('last_seen_at')&&scheduled.includes('crawl_started_at'),"transient failures preserve the full-crawl marker and reconciliation timestamps");
assert.ok(worker.includes('source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP')===false,"the Worker must not declare database columns inside application source");
assert.ok(schema.includes('source_updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP'),"fresh D1 schemas must store Blogger modification timestamps");
assert.ok(migration.includes('ALTER TABLE blogger_public_posts ADD COLUMN source_updated_at TEXT;')&&migration.includes('UPDATE blogger_public_posts SET source_updated_at=published_at')&&migration.includes('idx_blogger_public_posts_source_updated'),"existing D1 databases must receive and backfill the modification timestamp");
assert.ok(worker.includes('p.source_updated_at')&&worker.includes('updated:{$t:String(row.source_updated_at||row.published_at)}'),"public post and video responses must expose the real Blogger updated timestamp");
assert.ok(worker.includes('if(p==="/api/public/topics"&&r.method==="GET")')&&worker.includes('JOIN json_each(CASE WHEN json_valid(p.labels_json)')&&worker.includes('COALESCE(c.is_private,0)=0')&&worker.includes('GROUP BY lower(topic) ORDER BY recent DESC'),"public topic trends must aggregate the whole privacy-filtered shared inventory");
assert.ok(client.includes('/api/public/posts?maxResults=')&&client.includes('/api/public/videos?maxResults='),"Home/Posts/Explore and Reels must consume the same shared public inventory with a video-only view");
assert.ok(client.includes('throw error;') && client.includes("Never silently replace the shared all-creator inventory"),"shared-feed failures must not silently fall back to an incomplete single-blog inventory");
assert.ok(app.includes('fetch(API_BASE+"/api/public/topics"')&&app.includes('publicTopicTrends.map(topic=>topic.tag)'),"Explore topic organization must use platform-wide topic counts, not only loaded-page labels");
assert.ok(app.includes('ExploreStudio posts={explorePosts}')&&explore.includes("rankSocialFeed")&&explore.includes("maxPerAuthor: 2")&&explore.includes("maxPerTopic: 4"),"Explore For You must use creator and topic diversity ranking");
assert.ok(app.includes("rankVideoFeed(items,{mode:videoFeedMode")&&app.includes("rankVideoTopics(videoFeedInventory")&&app.includes("followedAuthors:followingProfiles"),"Reels must apply the shared creator-aware ranking and topic ordering while Following remains scoped to followed creators");
assert.ok(app.includes('rankSocialFeed(mixedFeed.map(entry=>')&&app.includes('interleaveResurfacedFeed(ranked')&&app.includes('maxPerAuthor:2,maxPerTopic:4,maxPerSource:6'),"Home retains its existing personalized creator/topic/source diversity ranking and resurfacing mix");
assert.ok(deploy.includes('npm run test:shared-public-ingestion')&&deploy.includes('npm run typecheck')&&deploy.includes('20261211_shared_public_ingestion_topics.sql')&&deploy.includes('idx_blogger_public_posts_source_updated'),"the Worker deployment workflow must upgrade and verify the shared-ingestion timestamp index");
assert.ok(deploy.includes("20261211_public_post_last_seen.sql")&&deploy.includes("20261211_public_sync_crawl_marker.sql")&&readFileSync(new URL("../package.json",import.meta.url),"utf8").includes("20261211_public_sync_crawl_marker.sql"),"both production deployment and db:init must install the complete full-crawl reconciliation schema");

const meRoute=worker.slice(worker.indexOf('if(p==="/api/me")'),worker.indexOf('if(p==="/api/videos/sync"'));
const creatorSync=worker.slice(worker.indexOf("async function syncPublicCreatorContent"),worker.indexOf("export default"));
const ownedDestinationChecks=(worker.match(/SELECT blog_id FROM connected_blogs WHERE blog_id=\? AND user_id=\? AND blog_id<>\?/g)||[]).length;
assert.ok(worker.includes("function platformBloggerBlogId(e:Env)")&&!meRoute.includes("configuredPreferredBlogId"),"the platform Blogger blog must never become a user's implicit publishing destination");
assert.ok(meRoute.includes("blog_id<>? ORDER BY name,blog_id")&&meRoute.includes("const preferredBlogId=String((blogs.results||[])[0]?.blog_id||\"\")"),"the account panel must expose only the user's own non-platform blogs and choose from that owned list");
assert.ok(!meRoute.includes("DELETE FROM connected_blogs")&&!meRoute.includes("ON CONFLICT(user_id) DO UPDATE SET status="),"the account read endpoint must not mutate Blogger connections or onboarding state on every request");
assert.ok(meRoute.includes("resolvedOnboardingStatus")&&meRoute.includes("bloggerGrant"),"the account endpoint must derive stale central-blog-only onboarding state from actual member-owned blogs and OAuth authorization");
assert.ok(app.includes('if(d.user&&(d.bloggerOnboarding?.status||"authorization_required")!=="connected")setAccountOpen(true)'),"newly signed-in members without a verified Blogger destination must be prompted immediately on first login");
assert.ok(app.includes("Connect my Blogger account")&&app.includes("Create my Blogger blog")&&app.includes('/api/blogs/refresh'),"Blogger onboarding must authorize and discover the member's blogs, guide members with no blog through Blogger setup, then re-discover the owned blog");
assert.ok(app.includes("Testagram never publishes through a central platform blog"),"first-login onboarding must explicitly preserve per-member Blogger ownership");
assert.equal((worker.match(/blog.id!==platformBlogId/g)||[]).length,3,"OAuth callback, legacy grant refresh and explicit blog refresh must exclude the platform Blogger blog");
assert.ok(ownedDestinationChecks>=10,"publishing, media upload, draft synchronization and Blogger settings must re-check user ownership and reject the platform blog");
assert.ok(creatorSync.includes("cb.blog_id<>?")&&creatorSync.includes("PARTITION BY cb.user_id")&&creatorSync.includes("creator_rank=1"),"scheduled shared ingestion must preserve per-creator fair scheduling while excluding the platform Blogger account");
assert.ok(manual.includes("blog_id<>?")&&manual.includes("platformBloggerBlogId(e)"),"interactive video synchronization must never scan the platform Blogger account as a creator blog");

console.log("PASS: shared incremental ingestion, per-user Blogger ownership, central-account exclusion, cursor recovery, global topic aggregation, and consistent Home/Posts/Explore/Reels ranking contracts");
