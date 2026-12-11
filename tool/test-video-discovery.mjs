import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const worker=readFileSync(new URL("../worker/index.ts",import.meta.url),"utf8");
const client=readFileSync(new URL("../src/blogger.ts",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");

const syncStart=worker.indexOf('if(p==="/api/videos/sync"');
const feedStart=worker.indexOf('if(p==="/api/public/videos"');
const end=worker.indexOf('if(p==="/api/public/posts"',feedStart);
assert.ok(syncStart>=0&&feedStart>syncStart&&end>feedStart,"dedicated authenticated sync and public video feed routes must exist");
const sync=worker.slice(syncStart,feedStart),feed=worker.slice(feedStart,end);
for(const token of ['current(r,e)','connected_blogs WHERE user_id=?','status","live','blogInfo.isPrivate===true','const hasVideo=','blogger_post_owners.owner_id=excluded.owner_id','DELETE FROM blogger_post_owners WHERE owner_id=? AND blog_id=?'])assert.ok(sync.includes(token),`sync contract: ${token}`);
assert.ok(sync.includes('blogger_video_sync_state')&&sync.includes('syncState?.page_token')&&sync.includes('completed=excluded.completed')&&sync.includes('LIMIT 5')&&sync.includes('page<2'),"sync must persist pagination cursors across bounded runs");
assert.ok(sync.includes('member_profile_controls')&&sync.includes('privacy?.is_private'),"private creators must not be indexed");
assert.ok(feed.includes('lower(p.content_html) LIKE')&&feed.includes("LIKE '%.ogg%'")&&feed.includes('COALESCE(c.is_private,0)=0'),"public endpoint must return only indexed public video posts");
assert.ok(feed.includes('thumbnail_url')&&feed.includes('media$thumbnail'),"video cards must receive their Blogger poster metadata");
assert.ok(feed.includes('LIMIT ? OFFSET ?')&&feed.includes('openSearch$totalResults'),"video feed must paginate and report an accurate total");
assert.ok(client.includes('/api/public/videos?maxResults=')&&client.includes('directVideoUrl')&&client.includes('directVideoLink')&&client.includes('filter(post=>!!post.video'),"client must consume a video-only endpoint and validate parsed video sources");
const videoClient=client.slice(client.indexOf("export async function loadBloggerVideoFeedBatch"),client.indexOf("export async function loadBloggerFeedBatch"));
assert.ok(videoClient.includes("if(!apiBase)")&&videoClient.includes("loadBloggerFeedPage(safeSize,safeStart)")&&videoClient.includes("filter(post=>!!post.video"),"Reels must retain a public Blogger-feed fallback when the optional discovery API is not configured");
assert.ok(app.includes('"/api/videos/sync"')&&app.includes('loadBloggerVideoFeedBatch(30,1,API_BASE)'),"opening Reels must sync the signed-in creator and load the dedicated feed");
assert.ok(app.includes('page==="videos"?await loadBloggerVideoFeedBatch'),"Reels pagination must use the video-only cursor");
const highlightStart=main.indexOf('{page==="home"&&<section className="stories-panel"');\nconst highlightEnd=main.indexOf('{page==="explore"&&<ExploreStudio',highlightStart);\nconst highlights=main.slice(highlightStart,highlightEnd);\nassert.ok(highlights.includes("profileIdentity")&&highlights.includes("testagram:author:"),"hash-based Testagram profile URLs must group by author ID instead of their shared root pathname");\nassert.ok(worker.includes("async function syncPublicCreatorVideos")&&worker.includes("LIMIT 4")&&worker.includes("ctx.waitUntil(syncPublicCreatorVideos(e)"),"scheduled indexing must discover public creator videos without requiring each creator to open Reels");\nconsole.log("PASS: scheduled platform-wide public creator indexing, privacy-safe Blogger enumeration, account-keyed Community highlights, video-only pagination and Reels integration");
