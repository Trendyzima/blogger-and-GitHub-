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
