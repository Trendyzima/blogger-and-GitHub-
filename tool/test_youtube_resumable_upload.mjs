import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

test("Testagram does not accept new YouTube uploads or use YouTube as a publishing destination", () => {
  assert.ok(worker.includes('if(p==="/api/youtube/uploads"||p.startsWith("/api/youtube/uploads/"))'));
  assert.ok(worker.includes('code:"blogger_only_media"'));
  assert.ok(worker.includes('},410)'));
  assert.ok(!app.includes("<YouTubeVideoUploader"));
  assert.ok(!app.includes("Use YouTube instead (optional)"));
});

test("Blogger is the only new media publishing destination", () => {
  assert.ok(app.includes("New Testagram video publishing uses Blogger only."));
  assert.ok(app.includes('purpose="Testagram post video" mediaType="video"'));
  assert.ok(worker.includes('if(p==="/api/media/upload-session"&&r.method==="POST"){'));
  assert.ok(worker.includes('if(p==="/api/media/upload"&&r.method==="POST"){'));
  assert.ok(worker.includes('if(p==="/api/media/draft-sync"&&r.method==="POST"){'));
});

test("legacy YouTube source discovery does not upload, copy or proxy video bytes", () => {
  assert.ok(worker.includes("discoverMyYouTubeVideos"));
  assert.ok(worker.includes("syncConnectedYouTubeSources"));
  assert.ok(worker.indexOf('if(p==="/api/youtube/uploads"||p.startsWith("/api/youtube/uploads/"))') < worker.indexOf('if(p==="/api/youtube/uploads"&&r.method==="POST")'));
});
