import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const main=readFileSync("src/main.tsx","utf8");
const css=readFileSync("src/video-experience.css","utf8");
const worker=readFileSync("worker/index.ts","utf8");
const workflow=readFileSync(".github/workflows/test-blogger-media-ingestion.yml","utf8");
const mediaDocs=readFileSync("docs/blogger-media-ingestion-validation.md","utf8");

test("vertical video feed has a real empty state and per-post snap cards",()=>{
 assert.ok(main.includes('page==="videos"?<div className="video-experience-shell"'));
 assert.ok(main.includes('className="short-video-feed" data-testid="short-video-feed"'));
 assert.ok(main.includes('videoFeedPosts.length===0?<div className="short-video-empty"'));
 assert.ok(main.includes('data-testid="short-video-feed"'));
 assert.ok(main.includes('data-video-card={p.id}'));
});

test("autoplay is intersection-gated, pauses when hidden and avoids eager downloads",()=>{
 for(const token of [`new IntersectionObserver`,`entry.intersectionRatio>=0.45`,`document.visibilityState===\"visible\"`,`src={near?src:undefined}`,`preload={near?\"metadata\":\"none\"}`,`ref.current?.pause()`,`prefers-reduced-motion: reduce`,`setMounted(embedded&&visible&&pageVisible)`]) assert.ok(main.includes(token),token);
});

test("embedded Blogger iframes mount only while visible and are removed when the tab or card is hidden",()=>{
 assert.ok(main.includes('setMounted(embedded&&visible&&pageVisible)'));
 assert.ok(main.includes('setActive(visible&&pageVisible)'));
 assert.ok(!main.includes('if(near&&embedded)setMounted(true)'));
});

test("embedded players fill the responsive post frame without oversized black letterboxing",()=>{
 for(const token of [".post-video .embedded-video", "width: 100% !important", "height: 100% !important", "aspect-ratio: 16 / 9"]) assert.ok(css.includes(token),token);
});

test("TikTok-style feed uses vertical snap, full-height cards, touch controls and safe areas",()=>{
 for(const token of ["scroll-snap-type: y mandatory","scroll-snap-stop: always","height: 100%","object-fit: cover","flex-direction: column","env(safe-area-inset-bottom)","overscroll-behavior-y: contain","@media (prefers-reduced-motion: reduce)"]) assert.ok(css.includes(token),token);
});

test("legacy generic upload route stays disabled while dedicated Blogger media upload verifies stored bytes",()=>{
 assert.ok(worker.includes("Blogger API v3 does not document a supported binary media-upload operation"));
 assert.ok(worker.includes('uploadMode:"native-blogger-editor"'));
 assert.ok(worker.includes("probeRequired:true"));
 assert.ok(worker.includes('},501)'));
 assert.ok(worker.includes('if(p==="/api/media/upload"&&r.method==="POST"){'));
 assert.ok(worker.includes("verifyBloggerMediaReference(rawUrl,kind,mime,null)"));
 assert.ok(worker.includes('uploadStatus:"verified"'));
 assert.ok(workflow.includes("workflow_dispatch:"));
 assert.ok(workflow.includes("test_blog_id:"));
 assert.ok(workflow.includes("Require both independent media probes to pass"));
 assert.ok(mediaDocs.includes("delayed media availability after draft cleanup"));
});

test("watch history is searchable, sortable, replay-aware, exportable and individually removable",()=>{
 for(const token of ["videoHistoryQuery","videoHistorySort","Most replayed","Search video history","activeVideoHistory=videoHistoryAccount===(accountUser?.id||\"anonymous\")?videoHistory:[]","visibleVideoHistory","playCount:(previous?.playCount||0)+1","removeVideoHistoryItem","exportVideoHistory","testagram-video-history.json","Clear history","Remove \"+item.title+\" from history","Most recently watched","https?:\\/\\//i.test(x.url)"]) assert.ok(main.includes(token),token);
 for(const token of ["video-history-filters","video-history-remove","video-history-tools"]) assert.ok(css.includes(token),token);
});

test("video discovery exposes creator-aware feed modes, topic filters, watch history and creation actions",()=>{
 for(const token of ['videoFeedMode','videoFeedMode==="following"','followingProfiles.includes(post.authorUrl)','videoFeedMode==="latest"','videoTopicFilter','videoTopicOptions','role="tablist" aria-label="Video feed selection"','For you','Following','Latest','Watch history','Discover creators','Create video']) assert.ok(main.includes(token),token);
 const experience=readFileSync(new URL("../src/video-creator-experience.css",import.meta.url),"utf8");
 for(const token of [".video-experience-shell",".video-feed-intro",".video-feed-modebar",".video-topic-rail","env(safe-area-inset-bottom)","@media(max-width:720px)"]) assert.ok(experience.includes(token),token);
});
test("creator profile and member profile pages share responsive identity, social proof and work archive patterns",()=>{
 for(const token of ['className="profile-page"','creator-portfolio-grid','profile-content-tabs','profile-stat-row','PROFILE CONTROL ROOM']) assert.ok(main.includes(token),token);
 const members=readFileSync(new URL("../src/member-pages.tsx",import.meta.url),"utf8");
 assert.ok(members.includes('className="member-profile-page"'));
 const experience=readFileSync(new URL("../src/video-creator-experience.css",import.meta.url),"utf8");
 for(const token of [".profile-page{",".creator-featured-work",".creator-portfolio-gallery",".profile-owner-studio",".member-profile-page",".member-profile-tabs","@media(max-width:720px)"]) assert.ok(experience.includes(token),token);
});
