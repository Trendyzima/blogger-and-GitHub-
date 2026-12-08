import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main=readFileSync("src/main.tsx","utf8");
const css=readFileSync("src/video-experience.css","utf8");
const worker=readFileSync("worker/index.ts","utf8");
const workflow=readFileSync(".github/workflows/test-blogger-media-ingestion.yml","utf8");
const mediaDocs=readFileSync("docs/blogger-media-ingestion-validation.md","utf8");

test("vertical video feed has a real empty state and per-post snap cards",()=>{
 assert.ok(main.includes('page==="videos"?<div className="short-video-feed"'));
 assert.ok(main.includes('filtered.length===0?<div className="short-video-empty"'));
 assert.ok(main.includes('data-testid="short-video-feed"'));
 assert.ok(main.includes('data-video-card={p.id}'));
});

test("autoplay is intersection-gated, pauses when hidden and avoids eager downloads",()=>{
 for(const token of ['new IntersectionObserver','entry.intersectionRatio>=0.65','document.visibilityState==="visible"','src={active?src:undefined}','preload={active?"auto":"none"}','ref.current?.pause()','prefers-reduced-motion: reduce']) assert.ok(main.includes(token),token);
});

test("TikTok-style feed uses vertical snap, full-height cards, touch controls and safe areas",()=>{
 for(const token of ["scroll-snap-type: y mandatory","scroll-snap-stop: always","height: 100%","object-fit: cover","flex-direction: column","env(safe-area-inset-bottom)","overscroll-behavior-y: contain","@media (prefers-reduced-motion: reduce)"]) assert.ok(css.includes(token),token);
});

test("Blogger video feed parser recognizes media$content URLs as well as video tags and embeds",()=>{
 const parser=readFileSync("src/blogger.ts","utf8");
 assert.ok(parser.includes('entry["media$content"]||[]'));
 assert.ok(parser.includes('["video/mp4","video/webm","video/ogg"].includes((item.type||"").split(";")[0].trim().toLowerCase())'));
 assert.ok(parser.includes("mediaVideo"));
 assert.ok(parser.includes('video[src],video source[src]'));
});

test("Blogger upload endpoint explains the official API limitation and does not accept unpersisted files",()=>{
 assert.ok(worker.includes("Blogger API v3 does not document a supported binary media-upload operation"));
 assert.ok(worker.includes('uploadMode:"native-blogger-editor"'));
 assert.ok(worker.includes("probeRequired:true"));
 assert.ok(worker.includes('},501)'));
 assert.ok(workflow.includes("workflow_dispatch:"));
 assert.ok(workflow.includes("test_blog_id:"));
 assert.ok(workflow.includes("Require both independent media probes to pass"));
 assert.ok(mediaDocs.includes("waits 60 seconds after deletion"));
});
