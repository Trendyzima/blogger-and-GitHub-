import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("YouTube sync stores only channel/video metadata and publishes no copied video binaries", async()=>{
 const source=await readFile(new URL("../worker/youtube-sync.ts",import.meta.url),"utf8");
 assert.match(source,/youtube\.nocookie\.com\/embed/);
 assert.match(source,/privacyStatus==="public"/);
 assert.match(source,/embeddable===true/);
 assert.match(source,/redirect:"error"/);
 assert.match(source,/youtube_video_posts/);
 assert.doesNotMatch(source,/arrayBuffer\(\)|response\.blob\(\)|R2Bucket|put\(.*video/i);
});
test("YouTube sync uses bounded page sizes and idempotent owner/blog/video keys", async()=>{
 const source=await readFile(new URL("../worker/youtube-sync.ts",import.meta.url),"utf8");
 assert.match(source,/maxResults:"50"/);
 assert.match(source,/PRIMARY KEY\(owner_id,blog_id,video_id\)/);
 assert.match(source,/youtube_pagination_cursor_did_not_advance/);
});

test("Worker exposes member-authorized YouTube OAuth, status, sync and disconnect routes", async()=>{
 const source=await readFile(new URL("../worker/index.ts",import.meta.url),"utf8");
 for(const required of ["/auth/youtube/start","flixnet_youtube_oauth","youtube.readonly","/api/youtube/status","/api/youtube/sync","/api/youtube/disconnect","syncYouTubeCreatorContent"])assert.ok(source.includes(required),required);
 assert.match(source,/identity\.sub/);
 assert.match(source,/channel\.uploadsPlaylistId/);
});
test("production deployment applies and verifies YouTube D1 schema only under explicit migration approval",async()=>{
 const workflow=await readFile(new URL("../.github/workflows/deploy-worker.yml",import.meta.url),"utf8");
 assert.match(workflow,/inputs\.apply_d1_migrations && !inputs\.audit_only/);
 assert.match(workflow,/20261213_youtube_channel_sync\.sql/);
 assert.match(workflow,/SELECT owner_id,blog_id,video_id,blogger_post_id,source_status FROM youtube_video_posts/);
});
