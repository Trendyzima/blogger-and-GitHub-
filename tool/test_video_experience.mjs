import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveTrustedVideoEmbed } from "../src/video-embed.ts";

const main=readFileSync("src/main.tsx","utf8");
const videoEmbed=readFileSync("src/video-embed.ts","utf8");
const css=readFileSync("src/video-experience.css","utf8");
const worker=readFileSync("worker/index.ts","utf8");
const blogger=readFileSync("src/blogger.ts","utf8");
const fed=readFileSync("src/federated-feed-card.tsx","utf8");
const unifiedPlayer=readFileSync("src/unified-video-player.tsx","utf8");
const workflow=readFileSync(".github/workflows/test-blogger-media-ingestion.yml","utf8");
const mediaDocs=readFileSync("docs/blogger-media-ingestion-validation.md","utf8");
const mediaProbe=readFileSync("scripts/test_blogger_media_ingestion.py","utf8");

test("Blogger native embed validation preserves opaque signed URLs byte-for-byte",()=>{
 const signed="https://www.blogger.com/video.g?token=0123456789abcdef&origin=blog.example&sig=provider-value%2Fwith%2Breserved";
 const resolved=resolveTrustedVideoEmbed(signed,true,"https://blueski.top");
 assert.equal(resolved?.url,signed);
 assert.equal(resolved?.watchUrl,signed);
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token=0123456789abcdef&token=abcdef0123456789",true,""),null);
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token=short",true,""),null);
 assert.equal(resolveTrustedVideoEmbed("http://www.blogger.com/video.g?token=0123456789abcdef",true,""),null);
 assert.equal(resolveTrustedVideoEmbed("https://attacker.example/video.g?token=0123456789abcdef",true,""),null);
});

test("vertical video feed has a real empty state and per-post snap cards",()=>{
 assert.ok(main.includes('page==="videos"?<div className="video-experience-shell"'));
 assert.ok(main.includes('className="short-video-feed" data-testid="short-video-feed"'));
 assert.ok(main.includes('videoFeedPosts.length===0?<div className="short-video-empty"'));
 assert.ok(main.includes('data-testid="short-video-feed"'));
 assert.ok(main.includes('data-video-card={p.id}'));
});

test("autoplay is intersection-gated, pauses when hidden and avoids eager downloads",()=>{
 for(const token of [`new IntersectionObserver`,`entry.intersectionRatio>=0.5`,`document.visibilityState===\"visible\"`,`src={near?playbackSource:undefined}`,`preload={active?\"auto\":near?\"metadata\":\"none\"}`,`ref.current?.pause()`,`prefers-reduced-motion: reduce`,`setMounted(embedded&&visible&&pageVisible&&(!reducedMotion||embeddedRequested))`]) assert.ok(main.includes(token),token);
});

test("every inactive or off-screen native video is explicitly paused before autoplay state resets",()=>{
 assert.ok(main.includes("if(!active){ref.current?.pause();setUserPaused(false);return}"));
});

test("Reels autoplay is muted, visibility-gated, inline, preloads the next clip and retries when media becomes playable",()=>{
 for(const token of [
  'immersive src={p.video||""}',
  'visible=entry.isIntersecting&&entry.intersectionRatio>=0.5',
  'rootMargin:"700px 0px 700px 0px"',
  'const activeObserver=hasObserver?new IntersectionObserver',
  'const preloadObserver=hasObserver?new IntersectionObserver',
  'threshold:[0,0.5,1]',
  'autoPlay={active&&!userPaused}',
  'playsInline',
  'preload={active?"auto":near?"metadata":"none"}',
  'onCanPlay=',
  'el.play()',
  'el.pause()',
  'muted={muted}',
  'onTimeUpdate=',
  'aria-label=\"Seek video\"',
  'aria-label=\"Video volume\"',
  'onToggleMute',
  'aria-label=\"Change playback speed\"',
  'aria-label=\"Toggle full screen\"',
  'requestPictureInPicture',
  'el.load()',
  'formatVideoTime',
  'aria-keyshortcuts',
  'prefers-reduced-motion: reduce',
 ]) assert.ok(main.includes(token),token);
});
test("Blogger CDN video URLs are assigned directly to the browser and never rewritten through the Cloudflare Worker",()=>{
 assert.ok(blogger.includes("function bloggerVideoDeliveryUrl("));
 assert.ok(blogger.includes("return url.href"),"validated Blogger CDN URLs must remain on their original host");
 assert.ok(!blogger.includes('"/media/proxy?url="+encodeURIComponent(url.href)'),"feed playback must not route Blogger video bytes through the Worker");
 assert.ok(blogger.includes('host==="blogger.googleusercontent.com"')&&blogger.includes('host==="bp.blogspot.com"'),"only HTTPS Blogger media hosts are treated as Blogger CDN sources");
});

test("native video elements across every feature surface autoplay muted only while visible",()=>{
 for(const token of [
  'querySelectorAll?.("video")',
  'video.closest(".autoplay-video-shell")',
  'video.muted=true;video.defaultMuted=true;video.setAttribute("muted","")',
  'video.autoplay=false;video.removeAttribute("autoplay")',
  'video.playsInline=true;video.setAttribute("playsinline","")',
  'entry.intersectionRatio>=0.5',
  'void video.play().catch(()=>{})',
  'video.pause()',
  'document.visibilityState==="visible"',
  'prefers-reduced-motion: reduce',
  'new MutationObserver',
 ]) assert.ok(main.includes(token),token);
});
test("immersive Reels use custom tap-to-pause and resume controls instead of browser chrome",()=>{
 assert.ok(main.includes('controls={!immersive}'));
 assert.ok(main.includes('className={"autoplay-video-shell"+(immersive?" immersive-video-player":"")}'));
 assert.ok(main.includes('setUserPaused(true);el.pause()'));
 assert.ok(main.includes('aria-label="Resume video"'));
 assert.ok(css.includes('.short-video-media .immersive-video-player video { object-fit: contain; cursor: pointer; }'));
});

test("Blogger direct-origin delivery redirects validated media to its owner CDN instead of relaying video bytes through the Worker",()=>{
 const start=worker.indexOf("async function proxyBloggerVideo(");
 const end=worker.indexOf("\nasync function run(",start);
 assert.ok(start>=0&&end>start,"Blogger delivery handler must remain isolated and auditable");
 const handler=worker.slice(start,end);
 assert.ok(handler.includes('target.protocol!=="https:"')&&handler.includes('host.endsWith(".blogger.googleusercontent.com")')&&handler.includes('host.endsWith(".bp.blogspot.com")'),"only HTTPS Blogger media origins may be redirected");
 assert.ok(handler.includes("status:302")&&handler.includes("location:target.href"),"video bytes must be delivered directly by Blogger rather than streamed through the Worker");
 assert.ok(!handler.includes("await fetch(")&&!handler.includes("new Response(upstream.body"),"the Worker must not relay Blogger video payloads");
 assert.ok(handler.includes('"cache-control":"no-store"')&&handler.includes('"referrer-policy":"no-referrer"'),"signed source URLs must not be cached or leaked as referrers");
});
test("unified video player ignores stale play failures after a source or visibility transition",()=>{
 const player=readFileSync("src/unified-video-player.tsx","utf8");
 assert.ok(player.includes("playbackRevisionRef"),"play attempts must be revision-scoped");
 assert.ok(player.includes("revision === playbackRevisionRef.current && error?.name !== \"AbortError\""),"late rejections from a previous clip must not poison the next clip");
 assert.ok(player.includes("playbackRevisionRef.current++"),"source and visibility transitions must invalidate older play attempts");
});
test("unified video player exposes buffering and retry recovery for native and Blogger iframe playback",()=>{
 for(const token of ["onWaiting={() => setLoading(true)}","onStalled={() => setLoading(true)}","onPlaying={() => setLoading(false)}","embedLoadTimerRef","setEmbedRetry(value => value + 1)","role=\"status\"","role=\"alert\""]) assert.ok(unifiedPlayer.includes(token),token);
});
test("immersive video preserves portrait and landscape source framing and reports buffering",()=>{
 assert.ok(css.includes(".short-video-media .immersive-video-player video { object-fit: contain; cursor: pointer; }"),"immersive video must not crop portrait or landscape footage");
 assert.ok(css.includes(".short-video-media iframe { display: block; width: 100%; height: 100%; max-height: none; border: 0; object-fit: contain;"),"provider players must use the non-cropping frame");
 assert.ok(main.includes("onWaiting={()=>setLoading(true)}")&&main.includes("onStalled={()=>setLoading(true)}")&&main.includes("onPlaying={()=>setLoading(false)}"),"buffering and recovery events must drive visible player state");
 assert.ok(main.includes('className="video-player-loading" role="status"'),"loading state must be announced accessibly");
 assert.ok(main.includes("onError={()=>{setLoading(false);setFailed(true)}}"),"fatal media errors must transition to the retry state");
});
test("cross-origin Blogger embeds expose loading, timeout recovery and a retry without replacing Blogger native controls",()=>{
 const start=main.indexOf("if(embedded&&trustedEmbed)");
 const end=main.indexOf('return <div className={"autoplay-video-shell"',start);
 const branch=main.slice(start,end);
 assert.ok(branch.includes("key={embedRetry}")&&branch.includes("ref={iframeRef}"),"retries must remount the same trusted native player iframe");
 assert.ok(main.includes("setTimeout(()=>{embedLoadTimerRef.current=undefined;setLoading(false);setFailed(true)},15000"),"a stalled embed must surface a bounded recovery state");
 assert.ok(main.includes("onLoad={()=>{clearEmbedLoadTimer();setLoading(false);setFailed(false)}}"),"successful Blogger iframe load must clear the loading state");
 assert.ok(main.includes("onError={()=>{clearEmbedLoadTimer();setLoading(false);setFailed(true)}}"),"Blogger iframe errors must expose recovery");
 assert.ok(branch.includes("Retry video")&&branch.includes("setEmbedRetry(value=>value+1)"),"members must be able to retry a failed Blogger player inline");
 assert.ok(branch.includes('allow="autoplay; encrypted-media; picture-in-picture; fullscreen"')&&branch.includes("allowFullScreen"),"Blogger retains its native playback controls and fullscreen capability");
 assert.ok(css.includes(".embedded-video .video-player-status{z-index:5;bottom:56px;pointer-events:auto;}"),"the recovery surface must remain usable above the embedded player");
});

test("Blogger videos are rendered through the shared visibility-aware native player in both vertical video discovery and ordinary post feeds",()=>{
 assert.ok(main.includes('<AutoplayVideo immersive src={p.video||""}'),"the vertical video feed must use the common player for every discovered Blogger video");
 assert.ok(main.includes('<AutoplayVideo src={p.video} postKey={p.url} apiBase={API_BASE} title={p.title} accountId={accountUser?.id}/>'),"ordinary unified posts must render Blogger videos through the same visibility-aware player");
 assert.ok(blogger.includes('/api/public/blogger-video?postKey=')&&blogger.includes("isBloggerNativeVideoUrl")&&blogger.includes("isBloggerDirectVideoUrl")&&blogger.includes("resolveVideoSources"),"native Blogger editor uploads must be resolved into a playable player URL before rendering");
 assert.ok(blogger.includes("loadBloggerVideoFeedBatch")&&main.includes("loadBloggerVideoFeedBatch(30,1,API_BASE)"),"the dedicated community video feed must fetch the shared Blogger video inventory");
 assert.ok(main.includes('autoPlay={active&&!userPaused}')&&main.includes('muted={muted}')&&main.includes("entry.intersectionRatio>=0.5"),"native video elements must autoplay muted only when their feed card is visible");
});

test("video discovery never substitutes the legacy single Blogger account for the member-owned community feed",()=>{
 const start=blogger.indexOf("export async function loadBloggerVideoFeedBatch");
 const end=blogger.indexOf("export async function loadBloggerFeedBatch",start);
 assert.ok(start>=0&&end>start,"video feed loader must remain a bounded independent function");
 const loader=blogger.slice(start,end);
 assert.ok(loader.includes("Unified member-owned video discovery requires the Testagram API"));
 assert.ok(!loader.includes("loadBloggerFeedPage(fallbackPageSize"),"404 fallback must not supplement the all-member index with the legacy single-account Blogger feed");
 assert.ok(loader.includes("loadTestagramPostsPage(fallbackPageSize,safeStart,base,true)"),"older Worker fallback must use the all-member shared public-post index and resolve its dedicated video playback URLs");
 assert.ok(loader.includes("return {posts,total:shared.total"),"fallback pagination total must remain the shared index total, not only the current page's video count");
});
test("general feed uses the Blogger-only player and never embeds external video providers",()=>{
 assert.ok(videoEmbed.includes('provider:"Blogger"'));
 assert.ok(videoEmbed.includes('host!=="www.blogger.com"||url.pathname!=="/video.g"'));
 assert.ok(!videoEmbed.includes("youtube-nocookie.com")&&!videoEmbed.includes("vimeo.com"));
 assert.equal(resolveTrustedVideoEmbed("https://www.youtube.com/embed/AbCdEfGh_12",true,"https://testagram.site"),null);
 assert.equal(resolveTrustedVideoEmbed("https://vimeo.com/123456789",true,"https://testagram.site"),null);
 assert.ok(blogger.includes('entry.provider==="blogger"?"blogger"'));
 assert.ok(main.includes('<AutoplayVideo immersive src={p.video||""}'));
});

test("token-protected Blogger videos are resolved lazily to direct media only after verified owner-scoped byte-range checks",()=>{
 assert.ok(main.includes("postKey={p.url} apiBase={API_BASE}"),"ordinary posts and Reels must pass their canonical Blogger post key to the lazy resolver");
 assert.ok(main.includes("/api/public/blogger-video?postKey=")&&main.includes("data.playerMode!==\"native\"")&&main.includes("data.rangeVerified!==true"),"only range-verified direct playback may replace the native iframe");
 assert.ok(main.includes("isVerifiedBloggerDirectVideo")&&main.includes("resolutionAttemptedRef.current===key"),"resolution must validate the CDN origin and avoid repeated requests");
 assert.ok(blogger.includes("if(isBloggerDirectVideoUrl(post.video))return"),"tokenized video.g URLs must not be skipped by the dedicated-feed resolver");
});
test("federated remote video autoplay requires consent and delegates visibility policy to the shared player",()=>{
 assert.ok(fed.includes('if(kind==="video"&&!loaded)'),"Blogger and non-Blogger federated video attachments must not request media before consent");
 assert.ok(fed.includes('if(kind==="video")return <UnifiedVideoPlayer src={item.url}'),"consented federated attachments must use the shared visibility-aware player");
 assert.ok(fed.includes('{remoteVideoLoaded ? <UnifiedVideoPlayer'),"federated Shorts must wait for the explicit load action even for Blogger-hosted media");
 assert.ok(!fed.includes('{bloggerVideoUrl || remoteVideoLoaded ? <UnifiedVideoPlayer'),"Blogger-hosted federation must not bypass consent");
 assert.ok(unifiedPlayer.includes("new IntersectionObserver")&&unifiedPlayer.includes("entry.intersectionRatio >= 0.62"),"shared player must gate autoplay on visibility");
 assert.ok(unifiedPlayer.includes("node.muted = muted")&&unifiedPlayer.includes("void node.play()")&&unifiedPlayer.includes("node.pause()"),"shared player must autoplay muted and pause offscreen");
 assert.ok(unifiedPlayer.includes('document.visibilityState === "visible"'),"shared player must pause while the page is hidden");
 assert.ok(fed.includes('referrerPolicy="no-referrer"')&&unifiedPlayer.includes("referrerPolicy={referrerPolicy}"),"consented remote media must not disclose the embedding page as a referrer");
});
test("Blogger native video.g embeds preserve the signed token and use Blogger's documented native controls",()=>{
 assert.ok(videoEmbed.includes('host!=="www.blogger.com"'));
 assert.ok(videoEmbed.includes('url.pathname!=="/video.g"'));
 assert.ok(main.includes('src={trustedEmbed.url}'));
 assert.ok(main.includes('allow="autoplay; encrypted-media; picture-in-picture; fullscreen"'));
 assert.ok(main.includes('referrerPolicy="strict-origin-when-cross-origin"'));
 assert.ok(videoEmbed.includes('url.searchParams.getAll("token")')&&videoEmbed.includes("tokens.length===1"),"only a single tokenized Blogger native player URL may be embedded");
 assert.ok(!videoEmbed.includes('params.set("autoplay","1")')&&!videoEmbed.includes('params.set("mute",')&&!videoEmbed.includes('params.set("playsinline","1")'),"do not apply undocumented YouTube-style playback parameters to Blogger");
 assert.ok(main.includes("setMounted(embedded&&visible&&pageVisible&&(!reducedMotion||embeddedRequested))"));
 assert.ok(main.includes('aria-label="Play embedded video"'),"reduced-motion users must receive an explicit play action");
 assert.ok(videoEmbed.includes('return {provider:"Blogger",url:value,watchUrl:value}'),"the complete opaque Blogger provider URL must be passed through unchanged");
});

test("embedded Blogger iframes mount only while visible and are removed when the tab or card is hidden",()=>{
 assert.ok(main.includes('setMounted(embedded&&visible&&pageVisible&&(!reducedMotion||embeddedRequested))'));
 assert.ok(main.includes('setActive(visible&&pageVisible)'));
 assert.ok(!main.includes('if(near&&embedded)setMounted(true)'));
});

test("embedded players fill the responsive post frame without oversized black letterboxing",()=>{
 for(const token of [".post-video .embedded-video", "width: 100% !important", "height: 100% !important", "aspect-ratio: 16 / 9"]) assert.ok(css.includes(token),token);
});

test("TikTok-style feed uses vertical snap, full-height cards, touch controls and safe areas",()=>{
 for(const token of ["scroll-snap-type: y mandatory","scroll-snap-stop: always","height: 100%","object-fit: contain","flex-direction: column","env(safe-area-inset-bottom)","overscroll-behavior-y: contain","@media (prefers-reduced-motion: reduce)"]) assert.ok(css.includes(token),token);
});

test("video composer uses Blogger-only video publishing and no YouTube upload path",()=>{
  assert.ok(main.includes("Blogger is the primary video destination."));
  assert.ok(main.includes("New videos are published through your own Blogger blog using Blogger’s native editor and player."));
  assert.ok(main.includes("BloggerMediaPicker"));
  assert.ok(main.includes("Complete the Blogger video upload using the Blogger video picker below before publishing."));
  assert.ok(!main.includes("YouTubeVideoUploader"));
  assert.ok(!main.includes("compose-youtube-secondary"));
  assert.ok(!main.includes("youtube-nocookie.com/embed/"));
  assert.ok(worker.includes('p==="/api/youtube/uploads"||p.startsWith("/api/youtube/uploads/")'));
  assert.ok(worker.includes("supported:false},410"));
  assert.ok(worker.includes("YouTube embeds are not accepted as Blogger media assets"));
  const nativeStart=worker.indexOf('if(p==="/api/public/videos"&&r.method==="GET"){');
  const nativeEnd=worker.indexOf('if(p==="/api/public/blogger-video"',nativeStart);
  const nativeFeed=worker.slice(nativeStart,nativeEnd);
  assert.ok(nativeFeed.includes("FROM blogger_public_posts")&&!nativeFeed.includes("youtube_public_videos"));
});
test("public media follows Blogger native upload while Testagram local binary upload remains fail-closed",()=>{
 const uploadStart=worker.indexOf('if(p==="/api/media/upload"&&r.method==="POST"){');
 const uploadEnd=worker.indexOf('if(p==="/api/media/upload-status"&&r.method==="GET"){',uploadStart);
 assert.ok(uploadStart>=0,"legacy media upload route must remain explicit");
 assert.ok(uploadEnd>uploadStart,"media upload route must end before status handling");
 const uploadRoute=worker.slice(uploadStart,uploadEnd);
 assert.ok(uploadRoute.includes("buildMail2BloggerMimeMessage"));
 assert.ok(uploadRoute.includes("gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media"));
 assert.ok(uploadRoute.includes("emailAccepted:true"));
 assert.ok(uploadRoute.includes("mail2bloggerAccessToken"),"image delivery must use the separately authorized Gmail token");
 assert.ok(uploadRoute.includes("reconcileMail2BloggerUploadJob")||worker.includes("reconcileMail2BloggerUploadJob"));
 assert.ok(!uploadRoute.includes("blogger.googleapis.com/upload"),"image bytes must not use an undocumented Blogger REST upload endpoint");
 assert.ok(worker.includes("Blogger API v3 does not document a supported binary media-upload operation"));
 assert.ok(worker.includes('uploadMode:"native-blogger-editor"'));
 assert.ok(worker.includes("probeRequired:true"));
 assert.ok(worker.includes('},501)'));
 assert.ok(main.includes("BloggerMediaPicker"));
 assert.ok(main.includes("Testagram post video"));
 assert.ok(main.includes("Verified Blogger photo selected for this post."));
 assert.ok(main.includes("Verified Blogger-native video selected for this post."));
 assert.ok(main.includes("Synchronize selected draft"));
 assert.match(main,/href=\{"https:\/\/draft\.blogger\.com\/blog\/posts\/"[\s\S]{0,180}target="_blank"/);
 assert.doesNotMatch(main,/href="https:\/\/www\.blogger\.com\/mediamanager" target="_blank"/,"media management must remain inside Testagram’s verified Blogger media orchestration");
 assert.doesNotMatch(main,/(?:window\.)?location\.(?:assign|replace)\s*\([^)]*blogger\.com/i,"Blogger navigation must remain user-initiated through explicit links.");
 assert.doesNotMatch(main,/(?:window\.)?location\.href\s*=\s*["'][^"']*blogger\.com/i,"Blogger navigation must not be forced by location assignment.");
 assert.ok(main.includes("/api/media/blogger-drafts?blogId="));
 assert.ok(main.includes("/api/media/draft-sync"));
 assert.ok(main.includes("Select this Blogger-hosted public image"));
 assert.ok(main.includes("Select this Blogger-hosted public video"));
 assert.ok(!main.includes("ENCRYPTED_MEDIA_PUBLISHING_READY"));
 const encryption=readFileSync("src/media-encryption.ts","utf8");
 assert.ok(encryption.includes('name: "AES-GCM"'));
 assert.ok(encryption.includes("new ReadableStream"));
 assert.ok(encryption.includes("decryptMediaStream"));
 const envelopes=readFileSync("src/media-key-envelope.ts","utf8");
 assert.ok(envelopes.includes("ECDH-P256/HKDF-SHA256/AES-256-GCM"));
 assert.ok(envelopes.includes("non-extractable"));
 assert.ok(workflow.includes("workflow_dispatch:"));
 assert.ok(workflow.includes("test_blog_id:"));
 assert.ok(workflow.includes("workflow_dispatch:"),"Blogger media verification must remain manual-only");
 assert.ok(workflow.includes("test_blog_id:"));
 assert.ok(workflow.includes("test_post_id:"));
 assert.ok(workflow.includes("python scripts/test_blogger_media_ingestion.py"));
 assert.ok(mediaProbe.includes("if not images:"),"read-only probe must require Blogger-hosted images");
 assert.ok(mediaProbe.includes("if not direct_videos and not native_videos:"),"read-only probe must require Blogger-hosted video");
 assert.ok(mediaDocs.includes("read-only API fetch and media-reference verification"));
 assert.ok(mediaDocs.includes("does not create, edit, publish, or delete"));
 assert.ok(mediaDocs.includes("repeat the read-only fetch and media checks later"));
});


test("mobile Reels uses the viewport instead of the discovery header's fixed-height card",()=>{
 const polish=readFileSync("src/world-class-mosaic.css","utf8");
 for(const token of [
  ".app-shell .video-experience-shell",
  "height:calc(100vh - 126px)!important;height:calc(100dvh - 126px)!important",
  "min-height:0!important",
  ".app-shell .video-feed-intro",
  ".app-shell .video-feed-modebar {left:10px;right:10px;justify-content:flex-start;gap:5px}",
  "object-fit:contain",
  "scroll-snap-type:y mandatory",
  "height:calc(100vh - 60px);height:calc(100dvh - 60px)",
 ]) assert.ok(polish.includes(token),token);
 assert.ok(polish.includes("display:inline-flex"),"mobile sound control must remain reachable");
});

test("home timeline video players preserve portrait and landscape source ratios without cover-cropping",()=>{
 const polish=readFileSync("src/world-class-mosaic.css","utf8");
 for(const token of [
  ".app-shell .post-card .post-video > .autoplay-video-shell > video",
  "height:auto",
  "aspect-ratio:auto",
  "object-fit:contain",
  "max-height:min(68dvh,560px)",
 ]) assert.ok(polish.includes(token),token);
});

test("watch history is searchable, sortable, replay-aware, exportable and individually removable",()=>{
 for(const token of ["videoHistoryQuery","videoHistorySort","Most replayed","Search video history","activeVideoHistory=videoHistoryAccount===(accountUser?.id||\"anonymous\")?videoHistory:[]","visibleVideoHistory","playCount:(previous?.playCount||0)+1","removeVideoHistoryItem","exportVideoHistory","testagram-video-history.json","Clear history","Remove \"+item.title+\" from history","Most recently watched","https?:\\/\\//i.test(x.url)"]) assert.ok(main.includes(token),token);
 for(const token of ["video-history-filters","video-history-remove","video-history-tools"]) assert.ok(css.includes(token),token);
});

test("vertical Watch fills the viewport, crops portrait clips intentionally and preserves landscape framing",()=>{
 assert.ok(main.includes('video.dataset.orientation=video.videoHeight>video.videoWidth?"portrait":"landscape"'));
 const creator=readFileSync("src/video-creator-experience.css","utf8");
 const mobile=readFileSync("src/world-class-experience.css","utf8");
 assert.ok(creator.includes('.short-video-media video[data-orientation="portrait"]')&&creator.includes("object-fit: cover"));
 assert.ok(creator.includes('.short-video-media video[data-orientation="landscape"]')&&creator.includes("object-fit: contain"));
 assert.ok(mobile.includes('height: calc(100dvh - 126px) !important'));
 assert.ok(mobile.includes('.app-shell .short-video-media video[data-orientation="portrait"]'));
 assert.ok(mobile.includes("scroll-snap-type: y mandatory"));
});

test("video discovery exposes creator-aware feed modes, topic filters, watch history and creation actions",()=>{
 for(const token of ['videoFeedMode','videoFeedMode==="following"','followedAuthors:followingProfiles','videoFeedMode==="latest"','videoTopicFilter','videoTopicOptions','role="tablist" aria-label="Video feed selection"','For you','Following','Latest','Watch history','Discover creators','Create video']) assert.ok(main.includes(token),token);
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

test("caption creator accepts canonical BCP 47 tags and rejects malformed language subtags",()=>{
 assert.ok(main.includes("function isValidCaptionLanguageTag(value:string)"));
 assert.ok(main.includes("Intl.getCanonicalLocales(value)[0]||\"\""));
 assert.ok(main.includes("!isValidCaptionLanguageTag(language)"));
 assert.equal(Intl.getCanonicalLocales("zh-Hant").length,1);
 assert.throws(()=>Intl.getCanonicalLocales("en--US"));
});

test("switching a reused video player resets caption selection and stale playback state",()=>{
 assert.ok(main.includes("const captionSignature=captions.map(track=>["));
 assert.ok(main.includes("setCaptionErrors([])"));
 assert.ok(main.includes("setCaptionsEnabled(defaultIndex>=0)"));
 assert.ok(main.includes("setSelectedCaption(Math.max(0,defaultIndex))"));
 assert.ok(main.includes("setCurrentTime(0);setDuration(0);setPlaybackRate(1)"));
});
test("caption languages are deduplicated by canonical BCP 47 identity across UI, feed and Worker",()=>{
 assert.ok(main.includes("function canonicalCaptionLanguageTag(value:string)"));
 assert.ok(main.includes("seenLanguages.has(canonicalCaptionLanguageTag(language).toLowerCase())"));
 assert.ok(blogger.includes("captionLanguages.has(canonicalCaptionLanguage(srclang))"));
 const publishing=readFileSync("worker/publishing.ts","utf8");
 assert.ok(publishing.includes("Intl.getCanonicalLocales(value)[0]?.toLowerCase()"));
 assert.equal(Intl.getCanonicalLocales("iw")[0].toLowerCase(),Intl.getCanonicalLocales("he")[0].toLowerCase());
});
test("video captions are real WebVTT tracks parsed from Blogger markup and rendered with native TextTracks",()=>{
 for(const token of ["export type VideoCaptionTrack","media.querySelectorAll(\"video track[src]\")","trackUrl.pathname.toLowerCase().endsWith(\".vtt\")","captionTracks:captionTracks.length?captionTracks:undefined"]) assert.ok(blogger.includes(token),token);
 for(const token of ["captions.map((track,index)=><track","track.mode=near&&captionsEnabled&&index===selectedCaption?\"showing\":\"disabled\"",
  "near&&captions.map((track,index)=><track","aria-label=\"Caption language\"",
  "disabled={captionErrors.length===captions.length}","aria-label={captionsEnabled?\"Turn captions off\":\"Turn captions on\"}","tracks.push(","compose-caption-studio","WebVTT (.vtt)","draftVideoCaptions.length"]) assert.ok(main.includes(token),token);
 assert.ok(css.includes(".reel-caption-controls"));
 assert.ok(css.includes("video::cue"));
});


test("mobile Reels final cascade overrides legacy creator sizing and hides the discovery header",()=>{
 const entry=readFileSync("src/main.tsx","utf8");
 const finalCss=readFileSync("src/world-class-experience.css","utf8");
 assert.ok(entry.indexOf('import "./world-class-experience.css"')>entry.indexOf('import "./video-creator-experience.css"'),"final Reels contract must load after legacy creator styles");
 for(const token of [".app-shell .video-feed-intro", "display: none !important", "height: calc(100dvh - 126px) !important", "min-height: 0 !important", ".app-shell .video-feed-modebar", "position: absolute", "scroll-snap-type: y mandatory"]) assert.ok(finalCss.includes(token),token);
});

test("immersive Reels visibility and preload observers are rooted in the nested video scroller",()=>{
 for(const token of ['target.closest<HTMLElement>(".short-video-feed")',"{root:scrollRoot,threshold:[0,0.5,1]}","{root:scrollRoot,threshold:[0,0.02],rootMargin:","(scrollRoot||window).addEventListener(\"scroll\",measure"]) assert.ok(main.includes(token),token);
});


test("native video surfaces play only the most focused video and respect explicit pause",()=>{
 for(const token of [
  "const visibleRatios=new Map<HTMLVideoElement,number>()",
  "const userPaused=new WeakSet<HTMLVideoElement>()",
  "const managerPauses=new WeakSet<HTMLVideoElement>()",
  "let focused:HTMLVideoElement|null=null,bestRatio=0",
  "const canAutoplay=document.visibilityState===\"visible\"&&!reducedMotion()&&bestRatio>=0.5",
  "if(video===focused&&canAutoplay&&!userPaused.has(video))",
  "document.addEventListener(\"play\",onNativeVideoPlay,true)",
  "document.addEventListener(\"pause\",onNativeVideoPause,true)",
  "if(managerPauses.has(video)){managerPauses.delete(video);return}",
  "if(ratio>=0.5&&document.visibilityState===\"visible\")userPaused.add(video)",
  "if(!video.isConnected){pauseManaged(video);observer?.unobserve(video);visibleRatios.delete(video);managed.delete(video);continue}",
  "if(root instanceof HTMLSourceElement){const parent=root.closest(\"video\");if(parent)prepare(parent)}",
  "if(record.type===\"attributes\"&&record.target instanceof HTMLSourceElement){const parent=record.target.closest(\"video\");if(parent)prepare(parent)}",
  "syncAll();",
 ]) assert.ok(main.includes(token),token);
});


test("Blogger native player URLs preserve the complete opaque signed URL",()=>{
 assert.ok(videoEmbed.includes("export function resolveTrustedVideoEmbed(value:string,_muted:boolean,_origin:string)"));
 assert.ok(videoEmbed.includes('host!=="www.blogger.com"||url.pathname!=="/video.g"'));
 assert.ok(videoEmbed.includes('return {provider:"Blogger",url:value,watchUrl:value}'));
 const token="BloggerSignedToken123456";
 const signedUrl="https://www.blogger.com/video.g?token="+token+"&origin=creator.blogspot.com&tracking=secret%2Fopaque";
 const resolved=resolveTrustedVideoEmbed(signedUrl,true,"https://blueski.top");
 assert.equal(resolved?.provider,"Blogger");
 assert.equal(resolved?.url,signedUrl);
 assert.equal(resolved?.watchUrl,signedUrl);
 const player=new URL(resolved.url);
 assert.equal(player.searchParams.get("token"),token);
 assert.equal(player.searchParams.get("origin"),"creator.blogspot.com");
 assert.equal(player.searchParams.get("tracking"),"secret/opaque");
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token=short",true,"https://blueski.top"),null);
 assert.equal(resolveTrustedVideoEmbed("https://blogger.com/video.g?token="+token,true,"https://blueski.top"),null);
 assert.equal(resolveTrustedVideoEmbed("https://youtube.com/embed/AbCdEfGh_12",true,"https://blueski.top"),null);
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token="+token+"&token=anotherToken123456",true,"https://blueski.top"),null);
});
test("Blogger-native Reels reject YouTube and Vimeo playback fallbacks",()=>{
 assert.ok(videoEmbed.includes('provider:"Blogger"'));
 assert.ok(!videoEmbed.includes("youtube-nocookie.com")&&!videoEmbed.includes("vimeo.com"));
 assert.ok(worker.includes("Testagram-authored YouTube uploads are not supported")||worker.includes("YouTube embeds are not accepted as Blogger media assets"));
 const nativeStart=worker.indexOf('if(p==="/api/public/videos"&&r.method==="GET"){');
 const nativeEnd=worker.indexOf('if(p==="/api/public/blogger-video"',nativeStart);
 const nativeFeed=worker.slice(nativeStart,nativeEnd);
 assert.ok(nativeFeed.includes("FROM blogger_public_posts"));
 assert.ok(!nativeFeed.includes("youtube_public_videos"));
 assert.ok(!nativeFeed.includes("'youtube' AS provider"));
 assert.ok(main.includes('<AutoplayVideo immersive src={p.video||""}')&&main.includes('<AutoplayVideo src={p.video} postKey={p.url} apiBase={API_BASE} title={p.title} accountId={accountUser?.id}/>' ));
});
 
test("Blogger-native video feed excludes YouTube as a storage or playback dependency",()=>{
  const nativeStart=worker.indexOf('if(p==="/api/public/videos"&&r.method==="GET"){');
  const nativeEnd=worker.indexOf('if(p==="/api/public/blogger-video"',nativeStart);
  const nativeFeed=worker.slice(nativeStart,nativeEnd);
  assert.ok(nativeFeed.includes("FROM blogger_public_posts"));
  assert.ok(!nativeFeed.includes("youtube_public_videos"));
  assert.ok(!nativeFeed.includes("'youtube' AS provider"));
});
test("Reels cards hide provider acknowledgements while preserving native playback",()=>{
  assert.ok(main.includes('className="short-video-provider">Community video</span>'));
  assert.ok(!main.includes('className="short-video-provider" data-provider='));
  assert.ok(!main.includes('p.provider==="blogger"?"Blogger":"Testagram"'));
  assert.ok(css.includes(".short-video-provider"));
  assert.ok(main.includes('<AutoplayVideo immersive src={p.video||""}'),"presentation changes must not replace the shared player");
});
test("homepage hides Blogger platform and provider acknowledgements without removing Blogger integration",()=>{
  assert.ok(!main.includes('<section className="side-panel status-panel">'));
  assert.ok(!main.includes('<small>{timeAgo(p.published)} <span>·</span> {p.provider==="blogger"?"Blogger":"Testagram"}</small>'));
  assert.ok(!main.includes("Blogger-originated articles retain their member-owned source"),"homepage integrity note must not expose the publishing provider");
  assert.ok(main.includes("loadBloggerFeedBatch")&&main.includes("loadBloggerVideoFeedBatch"),"Blogger feed ingestion remains connected to the homepage and video feed");
  assert.ok(main.includes('if(result==="connected"){')&&main.includes('setNotice("");')&&main.includes('setAccountOpen(false);'),"successful Blogger OAuth must not display or open a homepage acknowledgement");
});

 
test("opening Reels loads the dedicated all-member Blogger video inventory and refreshes it after owner sync",()=>{
 const start=main.indexOf('if(!API_BASE||page!=="videos")return;let live=true;const applyVideoPage=');
 const end=main.indexOf('},[page,API_BASE,accountUser?.id,accountUser?.isPrivate,accountUser?.bloggerIds?.length]);',start);
 assert.ok(start>=0&&end>start,"a page-scoped initial video inventory effect must exist");
 const effect=main.slice(start,end);
 assert.ok(effect.includes("loadBloggerVideoFeedBatch(30,1,API_BASE)"),"Reels must fetch its own video page instead of waiting for ordinary-feed pagination");
 assert.ok(effect.includes("setPosts(current=>{const known=new Set(current.map(post=>post.url))"),"deduplicate video results while preserving already-loaded posts");
 assert.ok(effect.includes("setVideoFeedCursor(result.nextStartIndex)")&&effect.includes("setFeedHasMore(result.hasMore)"),"initialize Reels pagination from the video endpoint response");
 assert.ok(effect.includes("setFeedLoadError(true)")&&effect.includes("setNotice("),"surface a recoverable feed error instead of silently showing an empty feed");
 assert.ok(effect.includes("const canRefreshOwnBlogs=")&&effect.includes("accountUser.bloggerIds?.length"),"only a signed-in member with connected public blogs can request owner-scoped discovery");
 assert.ok(effect.includes('"/api/videos/sync"')&&effect.includes("credentials:\"include\""),"trigger the existing owner-scoped sync using the current session without changing auth");
 assert.ok(effect.includes("applyVideoPage(refreshed)"),"reload and merge the public video inventory after successful owner sync");
 assert.ok(effect.includes("for(let attempt=0;attempt<3;attempt++)")&&effect.includes("window.setTimeout(resolve,1200)"),"Reels must poll the uncached public inventory while background Blogger repair completes");
 assert.ok(!effect.includes("syncResult.syncQueued"),"a successful owner sync with no newly due blogs must not suppress the post-sync inventory refresh");
});



test("the actual immersive unified player attaches the source before retrying autoplay",()=>{
 assert.ok(unifiedPlayer.includes('const target: Element | null = trustedEmbed ? frameRef.current : videoRef.current'));
 assert.ok(unifiedPlayer.includes('data.playerMode !== "native"'),"provider iframe responses must not be promoted to direct media");
 assert.ok(unifiedPlayer.includes('/api/public/blogger-video?postKey=')&&unifiedPlayer.includes('data.rangeVerified !== true'),"immersive Blogger embeds must attempt the same owner-scoped, byte-range-verified direct-media resolution");
 assert.ok(unifiedPlayer.includes('src={near ? playbackSrc : undefined}'));
 assert.ok(unifiedPlayer.includes('autoPlay={active && near && !failed}'));
 assert.ok(unifiedPlayer.includes('}, [active, near, pageVisible, failed, requestPlayback])'));
 assert.ok(unifiedPlayer.includes('onCanPlay={() => { setLoading(false); requestPlayback(); }}'));
 assert.ok(unifiedPlayer.includes('node.defaultMuted = muted'));
 assert.ok(unifiedPlayer.includes('node.playsInline = true'));
 assert.ok(unifiedPlayer.includes('node.setAttribute("playsinline", "")'));
 assert.doesNotMatch(unifiedPlayer,/play\(\)\.catch\(\(\)\s*=>\s*undefined\)/);
});
test("unified player fallback browsers retain viewport-gated playback without IntersectionObserver",()=>{
 assert.ok(unifiedPlayer.includes('if (typeof IntersectionObserver === "undefined")'));
 assert.ok(unifiedPlayer.includes('const measure = () =>'));
 assert.ok(unifiedPlayer.includes('rect.bottom >= rootTop - 700 && rect.top <= rootBottom + 700'));
 assert.ok(unifiedPlayer.includes('height / Math.max(1, Math.min(rect.height, rootHeight)) >= 0.62'));
 assert.ok(unifiedPlayer.includes('scrollTarget.addEventListener("scroll", measure, { passive: true })'));
 assert.ok(unifiedPlayer.includes('scrollTarget.removeEventListener("scroll", measure)'));
});
test("unified player releases native media resources outside the preload window and on observer cleanup",()=>{
 assert.ok(unifiedPlayer.includes('if (!near && node.hasAttribute("src"))'));
 assert.ok(unifiedPlayer.includes('node.removeAttribute("src")'));
 assert.ok(unifiedPlayer.includes('node.load()'));
 assert.ok(unifiedPlayer.includes('videoRef.current.removeAttribute("src")'));
 assert.ok(unifiedPlayer.includes("setNear(false);\n    setActive(false);\n    setFailed(false);\n    setAutoplayBlocked(false);"), "changing a reused player source must re-evaluate visibility and clear stale failure state before loading the next clip");
  assert.ok(unifiedPlayer.includes('activeObserver.disconnect();\n      preloadObserver.disconnect();\n      if (videoRef.current) {\n        videoRef.current.pause();\n        videoRef.current.removeAttribute("src");\n        videoRef.current.load();\n      }'), "IntersectionObserver teardown must release the media source and decoder resources");
 });
test("unified autoplay rejection is visible and has a user-gesture recovery",()=>{
 assert.ok(unifiedPlayer.includes('setAutoplayBlocked(true)'));
 assert.ok(unifiedPlayer.includes('className="unified-video-autoplay-fallback"'));
 assert.ok(unifiedPlayer.includes('aria-label="Play video"'));
 assert.ok(unifiedPlayer.includes('node.muted = true'));
 assert.ok(unifiedPlayer.includes("const revision = ++playbackRevisionRef.current"), "manual autoplay recovery must use the shared playback revision");
 assert.ok(unifiedPlayer.includes("if (revision === playbackRevisionRef.current) setAutoplayBlocked(false)"), "late successful recovery must not update a newer clip");
 assert.ok(unifiedPlayer.includes("if (revision === playbackRevisionRef.current) setAutoplayBlocked(true)"), "late failed recovery must not poison a newer clip");
});
test("Blogger native iframe remains provider-controlled and is mounted only for the active visible card",()=>{
 assert.ok(unifiedPlayer.includes('{active && pageVisible && !embedFailed && <iframe key={embedRetry} src={trustedEmbed.url}'));
 assert.ok(unifiedPlayer.includes('loading="eager"'));
 assert.ok(unifiedPlayer.includes('setPageVisible(document.visibilityState === "visible")'));
 assert.ok(unifiedPlayer.includes('allow="autoplay; encrypted-media; picture-in-picture; fullscreen"'));
 assert.ok(videoEmbed.includes('return {provider:"Blogger",url:value,watchUrl:value}'));
 assert.doesNotMatch(videoEmbed,/params\.set\(["'](?:autoplay|mute|playsinline)["']/);
});

test("only tokenized Blogger native player URLs may be embedded",()=>{
 const valid="https://www.blogger.com/video.g?token=0123456789abcdef&origin=creator.blogspot.com&sig=opaque";
 assert.equal(resolveTrustedVideoEmbed(valid,true,"https://blueski.top")?.url,valid);
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?origin=creator.blogspot.com",true,"https://blueski.top"),null);
 assert.equal(resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token=0123456789abcdef&token=abcdef0123456789",true,"https://blueski.top"),null);
 assert.equal(resolveTrustedVideoEmbed("https://attacker.example/video.g?token=0123456789abcdef",true,"https://blueski.top"),null);
});
