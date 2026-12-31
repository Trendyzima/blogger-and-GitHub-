import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractBloggerMediaAttachments } from "../worker/federation-media.ts";

const worker = readFileSync("worker/federation.ts", "utf8");
const workerIndex = readFileSync("worker/index.ts", "utf8");
const feedCard = readFileSync("src/federated-feed-card.tsx", "utf8");
const federationUi = readFileSync("src/federation.tsx", "utf8");
const main = readFileSync("src/main.tsx", "utf8");

test("outbound ActivityPub attachments preserve verified Blogger-origin media", () => {
  const html = `<p>Story</p><img src="https://blogger.googleusercontent.com/img/a/photo.png" alt="Cover"><video poster="https://blogger.googleusercontent.com/img/a/poster.jpg"><source src="https://blogger.googleusercontent.com/video/a/clip" type="video/mp4"></video>`;
  const attachments = extractBloggerMediaAttachments(html, {
    "https://blogger.googleusercontent.com/video/a/clip": "video/mp4",
  });
  assert.deepEqual(attachments.map(item => [item.type, item.mediaType]), [
    ["Image", "image/*"], ["Image", "image/*"], ["Document", "video/mp4"],
  ]);
  assert.equal(attachments[0].name, "Cover");
  assert.equal(attachments[2].url, "https://blogger.googleusercontent.com/video/a/clip");
});

test("outbound media extraction refuses non-Blogger hosts and unsafe URL forms", () => {
  const html = `<img src="https://evil.test/photo.jpg"><img src="http://blogger.googleusercontent.com/photo.jpg"><video src="https://user:pass@blogger.googleusercontent.com/clip.mp4"></video><video src="https://blogger.googleusercontent.com:8443/clip.mp4"></video>`;
  assert.deepEqual(extractBloggerMediaAttachments(html), []);
});

test("federated attachments require explicit consent before remote media loads", () => {
  assert.match(feedCard, /function safeHttpsUrl/);
  assert.match(feedCard, /function safeBloggerMediaUrl/);
  assert.match(feedCard, /safeBloggerMediaUrl\(post\.avatarUrl/);
  assert.match(feedCard, /Remote avatar not loaded for privacy/);
  assert.match(feedCard, /Remote media is not loaded automatically for privacy/);
  assert.match(feedCard, /src=\{item\.url\}/);
  assert.match(feedCard, /FederatedRemoteAttachment/);
  assert.match(feedCard, /storage===\"blogger\"/);
  assert.match(feedCard, /does not import, proxy, cache or re-host these bytes/);
  assert.match(feedCard, /referrerPolicy=\"no-referrer\"/);
  assert.doesNotMatch(feedCard, /onImportMedia/);
  assert.doesNotMatch(feedCard, /Blogger-hosted copy/);
  assert.match(federationUi, /FederatedRemoteAttachment attachment=\{attachment\}/);
  assert.doesNotMatch(federationUi, /src=\{attachment\.url\}/);
});

test("all federated videos, including Blogger-hosted attachments and Reels, require explicit consent before autoplay", () => {
  assert.match(feedCard, /if\(kind==="video"&&!loaded\)/);
  assert.match(feedCard, /function isNativeBloggerVideoUrl/);
  assert.match(feedCard, /const kind=isNativeBloggerVideoUrl\(item\.url\)\?"video"/);
  assert.match(feedCard, /if\(kind==="video"\)return <UnifiedVideoPlayer src=\{item\.url\}/);
  assert.doesNotMatch(feedCard, /if\(bloggerUrl&&kind==="video"\)return <(?:iframe|video)/);
  assert.match(feedCard, /\{remoteVideoLoaded \? <UnifiedVideoPlayer/);
  assert.doesNotMatch(feedCard, /\{bloggerVideoUrl \|\| remoteVideoLoaded \?/);
  assert.match(feedCard, /Load federated video/);
  assert.match(feedCard, /Remote video is not loaded automatically for privacy/);
  assert.match(feedCard, /referrerPolicy="no-referrer"/);
});

test("federated media import and rehosting endpoints are disabled without deleting metadata", () => {
  assert.match(worker, /Federated media stays on its originating server/);
  assert.match(worker, /return json\(\{error:.*\},410\)/);
  assert.doesNotMatch(worker, /loadVerifiedImportedMedia/);
  assert.doesNotMatch(worker, /applyVerifiedImportedMedia/);
  assert.doesNotMatch(worker, /enqueueFederatedMediaImportJobs/);
  assert.doesNotMatch(workerIndex, /dispatchFederatedMediaImportJobs/);
  assert.doesNotMatch(workerIndex, /reconcileFederatedMediaImportJobs/);
  assert.doesNotMatch(workerIndex, /deliverFederatedImageToBlogger/);
  assert.match(worker, /storage:"remote-reference",importRequired:false/);
  assert.match(worker, /User-directed discovery accepts public domains beyond the seed directory/);
});

test("origin-hosted remote media discloses consent and network visibility", () => {
  assert.match(feedCard, /Remote media is not loaded automatically for privacy/);
  assert.match(feedCard, /that host may see your network address/);
  assert.match(feedCard, /Blueski does not import, proxy, cache or re-host these bytes/);
});

test("user-directed instance discovery stays open beyond suggestions and bounded server-side", () => {
  assert.match(federationUi, /CURATED_INSTANCE_CANDIDATES/);
  assert.match(federationUi, /These are starting points, not a closed directory/);
  assert.match(federationUi, /you can also enter any public HTTPS domain/);
  assert.match(worker, /path === "\/api\/federation\/instances"/);
  assert.match(worker, /const user=await services\.current\(\);if\(!user\)return json\(\{error:"Sign in required"\},401\)/);
  assert.match(worker, /rateLimitScoped\("federation-instance-discovery:"\+user\.id,8,60\)/);
  assert.match(worker, /isPublicFederationDomain\(domain\)/);
  assert.match(worker, /safeRemoteUrl\("https:\/\/"\+raw,"Fediverse instance"\)/);
  assert.match(worker, /rawPeers\.slice\(0,500\)/);
  assert.match(worker, /slice\(0,15\)/);
  assert.match(worker, /federation-instance-discovery:/);
  assert.match(worker, /redirect: "manual"/);
  assert.doesNotMatch(worker, /CURATED_FEDERATION_INSTANCE_DOMAINS/);
  assert.doesNotMatch(federationUi, /SEED_INSTANCE_CANDIDATES/);
  const uiSeedMatch = federationUi.match(/const CURATED_INSTANCE_CANDIDATES = (\[[\s\S]*?\]) as const;/);
  const backendSeedMatch = worker.match(/export const SEED_FEDERATION_INSTANCE_DOMAINS = (\[[\s\S]*?\]) as const;/);
  assert.ok(uiSeedMatch && backendSeedMatch, "frontend and backend must expose the same suggestion seed list");
  const uiDomains = JSON.parse(uiSeedMatch[1]).map((item) => item.domain);
  const backendDomains = JSON.parse(backendSeedMatch[1]);
  assert.deepEqual(backendDomains, uiDomains);
  assert.match(worker, /const suggested=SEED_FEDERATION_INSTANCE_DOMAINS\.includes\(domain as typeof SEED_FEDERATION_INSTANCE_DOMAINS\[number\]\)/);
  assert.match(worker, /return json\(\{instance:\{\.\.\.instance,suggested\}\}\)/);
  assert.match(worker, /healthStatus:"reachable"/);
});

test("federated posts and remote actor profiles are integrated across the product", () => {
  assert.doesNotMatch(main, /importFederatedMedia/);
  assert.match(main, /FederatedWorldPulse/);
  assert.match(main, /FederatedActorProfile/);
  assert.match(main, /onOpenActor=\{openProfile\}/);
  assert.match(main, /view===\"saved\"&&saved\.includes\(post\.url\)/);
  assert.match(main, /eligibleFederatedFeed=federatedFeedBase\.filter\(post=>\(view!=="saved"\|\|saved\.includes\(post\.url\)\)/);
  assert.match(federationUi, /REMOTE ACTIVITYPUB IDENTITY/);
  assert.match(federationUi, /Canonical actor:/);
  assert.match(federationUi, /Follow on Fediverse/);
  assert.match(federationUi, /Across the Fediverse/);
});

test("federated content is wired into shared feed, discovery, saved and profile surfaces", () => {
  assert.match(main, /visibleHomeFeed\.map\(entry=>\{if\(entry\.source===\"federation\"\)return <FederatedDiscoveryCard/);
  assert.match(main, /const shouldMixCommunityFeed=\(page==="home"\|\|page==="posts"\|\|page==="desk"\|\|page==="saved"/);
  assert.match(main, /view===\"saved\"&&saved\.includes\(post\.url\)/);
  assert.ok((main.match(/federatedPosts=\{visibleFederatedDiscoveryPosts\}/g) || []).length >= 4);
  assert.match(feedCard, /onSave: \(\) => void/);
  assert.match(feedCard, /aria-label=\{saved \? "Remove federated bookmark" : "Save federated post"\}/);
  assert.match(main, /saved=\{saved\.includes\(entry\.post\.url\)\} onSave=\{\(\)=>void toggle\(entry\.post\.url\)\}/);
  assert.match(main, /FederatedActorProfile actorUrl=\{selectedProfile\}/);
  assert.match(main, /FederatedWorldPulse posts=\{visibleFederatedDiscoveryPosts\}/);
});

test("Blogger native player embeds remain opaque ActivityPub attachments", () => {
  const url = "https://www.blogger.com/video.g?token=public-video-token";
  const attachments = extractBloggerMediaAttachments('<iframe src="'+url+'" title="Native video"></iframe>', { [url]: "video/x-blogger-embed" });
  assert.deepEqual(attachments.map(item => [item.type,item.mediaType,item.url]), [["Document","text/html",url]]);
  assert.deepEqual(extractBloggerMediaAttachments('<iframe src="https://www.blogger.com/blog/posts/12345"></iframe>', {}), []);
});

test("local member profile exposes its own WebFinger identity", () => {
  assert.match(main, /FederatedLocalIdentityCard/);
  assert.match(federationUi, /export function FederatedLocalIdentityCard/);
  assert.match(federationUi, /webfingerHandle/);
  assert.match(federationUi, /Open ActivityPub profile/);
  assert.match(federationUi, /YOUR FEDIVERSE IDENTITY/);
});
