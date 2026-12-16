import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const composer = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const orchestrator = readFileSync(new URL("../src/media-upload-orchestrator.ts", import.meta.url), "utf8");

test("Testagram no longer exposes YouTube as a native video upload destination", () => {
  assert.ok(worker.includes('p==="/api/youtube/uploads"||p.startsWith("/api/youtube/uploads/")'));
  assert.ok(worker.includes('storage:"blogger",supported:false},410'));
  assert.ok(!composer.includes("YouTubeVideoUploader"));
  assert.ok(!composer.includes("youtube-nocookie.com/embed/"));
});

test("Testagram-authored Blogger posts reject YouTube embeds as media assets", () => {
  assert.ok(worker.includes("YouTube embeds are not accepted as Blogger media assets"));
  assert.ok(worker.includes("if(youtubeVideoIds.length)return json"));
});

test("the shared composer routes selected videos through the Blogger native editor picker", () => {
  assert.ok(composer.includes('purpose="Testagram post video"'));
  assert.ok(composer.includes('mediaType="video"'));
  assert.ok(composer.includes("BloggerMediaPicker"));
  assert.ok(composer.includes("Complete the Blogger video upload using the Blogger video picker below before publishing."));
  assert.ok(orchestrator.includes('base + "/api/media/upload-session"'));
  assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
  assert.ok(orchestrator.includes('base + "/api/media/draft-sync"'));
});

test("public video discovery returns Blogger posts only and never generates YouTube embeds", () => {
  const start = worker.indexOf('if(p==="/api/public/videos"&&r.method==="GET"){');
  const end = worker.indexOf('if(p==="/api/public/topics"', start);
  assert.ok(start >= 0 && end > start);
  const route = worker.slice(start, end);
  assert.ok(route.includes("FROM blogger_public_posts"));
  assert.ok(route.includes('provider:"blogger"'));
  assert.ok(route.includes("blogger.googleusercontent.com"));
  assert.ok(route.includes("bp.blogspot.com"));
  assert.ok(!route.includes("youtube.com/embed"));
  assert.ok(!route.includes("youtube_public_videos"));
  assert.ok(!route.includes('src="https://www.youtube.com/embed/'));
});

test("Blogger video resolution prefers a verified range-playable URL and falls back only to Blogger's own player", () => {
  const start = worker.indexOf('if(p==="/api/public/blogger-video"&&r.method==="GET"){');
  const end = worker.indexOf('if(p==="/api/public/posts"', start);
  assert.ok(start >= 0 && end > start);
  const route = worker.slice(start, end);
  assert.ok(route.includes('verifyBloggerMediaReference(candidate,"video","auto",null)'));
  assert.ok(route.includes('playerMode:"native"'));
  assert.ok(route.includes("if(!verified.rangeVerified)continue;"));
  assert.ok(route.includes('playerMode:"blogger_native"'));
  assert.ok(route.includes("Blogger video.g tokens are opaque playback capabilities"));
  assert.ok(!route.includes("youtube.com/embed"));
});

test("YouTube account linking, if retained, requests read-only access only", () => {
  const start = worker.indexOf('if(p==="/auth/youtube/start"');
  const end = worker.indexOf('if(p==="/auth/youtube/callback"', start);
  assert.ok(start >= 0 && end > start);
  const route = worker.slice(start, end);
  assert.ok(route.includes("scope:YOUTUBE_READONLY_SCOPE"));
  assert.ok(!route.includes("YOUTUBE_UPLOAD_SCOPE"));
});
