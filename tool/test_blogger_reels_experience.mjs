import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("member-owned Blogger videos are loaded into the dedicated Reels route", () => {
  const main = read("../src/main.tsx");
  const blogger = read("../src/blogger.ts");
  assert.match(main, /loadBloggerVideoFeedBatch/);
  assert.match(main, /page===\"videos\"\?!!p\.video/);
  assert.match(blogger, /\/api\/public\/videos\?/);
  assert.match(blogger, /\/api\/public\/blogger-video\?/);
  assert.match(blogger, /post\.provider!==\"blogger\"/);
  assert.match(blogger, /refusing to substitute a single Blogger account/);
});

test("Reels use vertical snap playback with native Blogger embeds and real social actions", () => {
  const main = read("../src/main.tsx");
  const css = read("../src/video-experience.css");
  assert.match(main, /<AutoplayVideo immersive src=\{p\.video\|\|\"\"\}/);
  assert.match(main, /className=\"short-video-actions\"/);
  assert.match(main, /toggleLike\(p\)/);
  assert.match(main, /openPostDetail\(p\)/);
  assert.match(main, /toggleRepost\(p\)/);
  assert.match(main, /share\(p\)/);
  assert.match(main, /toggle\(p\.id\)/);
  assert.match(main, /toggleSuggestedCreatorFollow\(p\.authorUrl/);
  assert.match(css, /scroll-snap-type:\s*y mandatory/);
  assert.match(css, /scroll-snap-stop:\s*always/);
  assert.match(css, /\.short-video-follow/);
});

test("the Reels route is named consistently in desktop, mobile and startup navigation", () => {
  const nav = read("../src/app-navigation.ts");
  const main = read("../src/main.tsx");
  const html = read("../index.html");
  assert.match(nav, /page: \"videos\", label: \"Reels\"/);
  assert.doesNotMatch(nav, /page: \\"videos\\", label: \\"Videos\\"/, "every navigation surface must use the Reels label");
  assert.match(main, /page===\"videos\"\?\"Reels\"/);
  assert.match(main, /TESTAGRAM REELS/);
  assert.match(html, /#\/videos\">Reels<\/a>/);
});

test("Reels Follow uses member IDs when a Blogger profile URL is unavailable", () => {
  const main = read("../src/main.tsx");
  assert.match(main, /const authorId=new URLSearchParams\(hashQuery\)\.get\("author"\)/);
  assert.match(main, /const target=authorId\?\{userId:authorId\}:\{profileUrl\}/);
});

test("Reels supports attributed video-response remixes through the creator's own Blogger blog", () => {
  const main = read("../src/main.tsx");
  assert.match(main, /const remixVideo=\(p:SocialPost\)=>/);
  assert.match(main, /setQuotedPost\(\{url:p\.url,title:p\.title\.slice\(0,300\),author:p\.author\.slice\(0,160\),authorImage:p\.authorImage\}\);setDraftType\("video"\)/);
  assert.match(main, /onClick=\{\(\)=>remixVideo\(p\)\} aria-label="Remix video"/);
  assert.match(main, /publish from your connected Blogger blog/);
});
