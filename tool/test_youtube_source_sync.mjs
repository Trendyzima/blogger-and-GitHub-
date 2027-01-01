import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { discoverMyYouTubeVideos, normalizeYouTubeVideo, youtubeVideoUrl } from "../worker/youtube.ts";
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261213_youtube_source_sync.sql", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const blogger = readFileSync(new URL("../src/blogger.ts", import.meta.url), "utf8");
const classification = readFileSync(new URL("../worker/video-classification.ts", import.meta.url), "utf8");

const video = (id, extra = {}) => ({
  id,
  snippet: { title: "A creator video", description: "Original description", channelId: "UC_creator", channelTitle: "Creator", publishedAt: "2026-12-12T10:00:00Z", thumbnails: { high: { url: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" } } },
  status: { privacyStatus: "public", embeddable: true, madeForKids: false },
  ...extra,
});

test("YouTube source adapter accepts only canonical 11-character video IDs", () => {
  assert.equal(youtubeVideoUrl("abcdefghijk"), "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(youtubeVideoUrl("short"), null);
  assert.equal(youtubeVideoUrl("abcdefghij!"), null);
});

test("normalization preserves original metadata and rejects private, unlisted and non-embeddable videos", () => {
  const normalized = normalizeYouTubeVideo(video("abcdefghijk"));
  assert.equal(normalized?.title, "A creator video");
  assert.equal(normalized?.canonicalUrl, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(normalized?.thumbnailUrl, "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
  assert.equal(normalized?.madeForKids, false);
  assert.equal(normalizeYouTubeVideo(video("abcdefghijk", { status: { privacyStatus: "unlisted", embeddable: true } })), null);
  assert.equal(normalizeYouTubeVideo(video("abcdefghijk", { status: { privacyStatus: "private", embeddable: true } })), null);
  assert.equal(normalizeYouTubeVideo(video("abcdefghijk", { status: { privacyStatus: "public", embeddable: false } })), null);
});

test("discovery reads only the authenticated channel uploads playlist and bounds pagination", async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: new URL(url), init });
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/channels")) return Response.json({ items: [{ id: "UC_creator", snippet: { title: "Creator" }, contentDetails: { relatedPlaylists: { uploads: "UU_creator" } } }] });
    if (parsed.pathname.endsWith("/playlistItems")) return Response.json({ items: [{ contentDetails: { videoId: "abcdefghijk" } }, { contentDetails: { videoId: "lmnopqrstuv" } }] });
    if (parsed.pathname.endsWith("/videos")) return Response.json({ items: [video("abcdefghijk"), video("lmnopqrstuv", { status: { privacyStatus: "unlisted", embeddable: true } })] });
    throw new Error("Unexpected endpoint");
  };
  const result = await discoverMyYouTubeVideos("access-token", fetcher, 100);
  assert.equal(result.channelId, "UC_creator");
  assert.equal(result.videos.length, 1);
  assert.equal(result.videos[0].videoId, "abcdefghijk");
  assert.equal(result.nextPageToken, null);
  assert.deepEqual(result.checkedVideoIds, ["abcdefghijk", "lmnopqrstuv"]);
  assert.deepEqual(result.checkedVideoIds, ["abcdefghijk", "lmnopqrstuv"]);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => call.init.headers.authorization === "Bearer access-token"));
  assert.equal(calls[0].url.searchParams.get("mine"), "true");
  assert.equal(calls[1].url.searchParams.get("playlistId"), "UU_creator");
  assert.equal(calls[2].url.searchParams.get("id"), "abcdefghijk,lmnopqrstuv");
});

test("adapter never fetches video bytes or accepts untrusted video URLs", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(new URL(url));
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/channels")) return Response.json({ items: [{ id: "UC_creator", contentDetails: { relatedPlaylists: { uploads: "UU_creator" } } }] });
    if (parsed.pathname.endsWith("/playlistItems")) return Response.json({ items: [{ contentDetails: { videoId: "abcdefghijk" } }] });
    return Response.json({ items: [video("abcdefghijk")] });
  };
  await discoverMyYouTubeVideos("token", fetcher, 1);
  assert.ok(calls.every(url => url.hostname === "www.googleapis.com" && url.pathname.startsWith("/youtube/v3/")));
});

test("Worker exposes owner-scoped OAuth, sync, pause, exclude and disconnect controls", () => {
  for (const token of [
    'p==="/auth/youtube/start"',
    'p==="/auth/youtube/callback"',
    "flixnet_youtube_oauth=${state}.${verifier}.${me.id}",
    "initiatingUserId!==me.id",
    'p==="/api/youtube/status"',
    'p==="/api/youtube/sync"',
    'p==="/api/youtube/pause"',
    'p==="/api/youtube/disconnect"',
    'p.startsWith("/api/youtube/videos/")',
    "initiatingUserId",
    "initiatingUserId!==me.id",
    "flixnet_youtube_oauth=${state}.${verifier}.${me.id}",
    "YOUTUBE_READONLY_SCOPE",
    "encrypted_refresh_token",
    "sync_enabled",
    "SELECT user_id FROM youtube_connections WHERE channel_id=? AND user_id<>?",
    "crawl_started_at",
    "crawlStartedAt",
    "metadata_refreshed_at<datetime('now','-30 days')",
    "syncConnectedYouTubeSources(e,dailyMaintenance,ctx)",
    "retentionRemoved",
    "Enforce Google's 30-day API-data retention once per UTC day, not on every queue tick",
    "checkedVideoIds",
    "YOUTUBE_PUBLIC_FEED_ENABLED",
    "unavailableIds",
    "DELETE FROM youtube_public_videos WHERE owner_id=? AND video_id=?",
    "invalidateBloggerPublicPostsCache",
  ]) assert.ok(worker.includes(token), "Worker missing " + token);
});

test("native public video feed is Blogger-only while read-only YouTube discovery remains separate", () => {
  const start=worker.indexOf('if(p==="/api/public/videos"&&r.method==="GET"){');
  const end=worker.indexOf('if(p==="/api/public/blogger-video"',start);
  const nativeFeed=worker.slice(start,end);
  assert.ok(nativeFeed.includes("FROM blogger_public_posts"));
  assert.ok(nativeFeed.includes("'blogger' AS provider"));
  assert.ok(nativeFeed.includes("p.has_video=1"));
  assert.ok(!nativeFeed.includes("instr(lower(p.content_html)"));
  assert.ok(worker.includes('import { isBloggerVideoPost } from "./video-classification"'));
  assert.ok(classification.includes("blogger.googleusercontent.com") && classification.includes("bp.blogspot.com"));
  assert.ok(!nativeFeed.includes("youtube_public_videos"));
  assert.ok(!nativeFeed.includes("'youtube' AS provider"));
  assert.ok(!nativeFeed.includes('src="https://www.youtube.com/embed/'));
  assert.ok(nativeFeed.includes("COALESCE(c.is_private,0)=0"));
  assert.ok(nativeFeed.includes("openSearch$totalResults"));
  assert.ok(worker.includes("YOUTUBE_PUBLIC_FEED_ENABLED")&&worker.includes("youtube_public_videos")&&worker.includes("'youtube' AS provider"),
    "optional external YouTube source discovery remains a separate gated integration, not the native Blogger video feed");
});

test("YouTube uploads are retired and OAuth remains read-only for optional source discovery", () => {
  assert.ok(worker.includes('p==="/api/youtube/uploads"||p.startsWith("/api/youtube/uploads/")'));
  assert.ok(worker.includes('storage:"blogger",supported:false},410'));
  const start=worker.indexOf('if(p==="/auth/youtube/start"');
  const end=worker.indexOf('if(p==="/auth/youtube/callback"',start);
  const route=worker.slice(start,end);
  assert.ok(route.includes("scope:YOUTUBE_READONLY_SCOPE"));
  assert.ok(!route.includes("YOUTUBE_UPLOAD_SCOPE"));
});

test("one YouTube channel cannot be claimed by two Testagram accounts, including concurrent OAuth callbacks", () => {
  assert.ok(migration.includes("CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_connections_channel ON youtube_connections(channel_id)"));
  assert.ok(worker.includes("SELECT user_id FROM youtube_connections WHERE channel_id=? AND user_id<>?"));
  assert.ok(worker.includes("const connectionWrite=await e.DB.prepare"));
  assert.ok(worker.includes("if(!connectionWrite)return new Response"));
  assert.ok(worker.includes("?youtube=channel_already_linked"));
  assert.ok(worker.includes("?youtube=account_changed"));
});

test("D1 stores metadata and encrypted credentials, never audiovisual bytes", () => {
  for (const token of ["youtube_connections", "encrypted_refresh_token", "youtube_public_videos", "youtube_sync_state", "metadata_refreshed_at", "excluded_at"]) {
    assert.ok(migration.includes(token), "Migration missing " + token);
  }
  assert.doesNotMatch(migration, /BLOB|video_bytes|media_bytes/i);
});

test("existing account panel offers YouTube connection and member controls without feed-renderer changes", () => {
  for (const token of [
    '"/api/youtube/status"',
    '"/api/youtube/sync"',
    '"/api/youtube/pause"',
    '"/api/youtube/disconnect"',
    '"/api/youtube/videos/"',
    "Connect my YouTube channel",
    "Synchronize my videos",
    "Exclude",
    "Disconnect YouTube",
  ]) assert.ok(app.includes(token), "Account UI missing " + token);
});

test("manual and scheduled YouTube synchronization use expiring leases and recheck connection state", () => {
  for (const token of [
    "lease_until<datetime('now')",
    "datetime('now','+5 minutes')",
    "if(!Number(lease.meta?.changes||0))",
    "if(!Number(claim.meta?.changes||0))continue",
    "SELECT channel_id,sync_enabled FROM youtube_connections WHERE user_id=?",
    "The YouTube connection changed during synchronization",
    "The YouTube connection was removed during synchronization.",
    "A different YouTube channel was connected during synchronization.",
    "INSERT OR IGNORE INTO youtube_sync_state(user_id) VALUES(?)",
    "bind(result.nextPageToken,result.nextPageToken?crawlStartedAt:null,account.user_id)",
    "lease_until=NULL",
  ]) assert.ok(worker.includes(token), "Missing concurrency safeguard: " + token);
  assert.ok(migration.includes("lease_until TEXT"));
  assert.ok(schema.includes("lease_until TEXT"));
});

test("manual YouTube sync always releases its lease on success, conflict, or thrown provider failure", () => {
  const routeStart=worker.indexOf('if(p==="/api/youtube/sync"');
  const routeEnd=worker.indexOf('if(p==="/api/youtube/pause"', routeStart);
  const route=worker.slice(routeStart,routeEnd);
  assert.ok(route.includes("try{"));
  assert.ok(route.includes("finally{await e.DB.prepare(\"UPDATE youtube_sync_state SET lease_until=NULL"));
});

test("failed YouTube token refresh and scheduled sync release their leases immediately", () => {
  assert.ok(worker.includes("last_error_code='token_refresh_failed',lease_until=NULL"));
  assert.ok(worker.includes("last_error_code=excluded.last_error_code,last_synced_at=CURRENT_TIMESTAMP,lease_until=NULL"));
  assert.ok(worker.includes("last_error_code=excluded.last_error_code,last_synced_at=CURRENT_TIMESTAMP,lease_until=NULL"));
});

test("YouTube OAuth outcomes are visible to the member in the existing account panel", () => {
  assert.ok(app.includes('{youtubeStatus&&<><div className="account-connected"'), "hide YouTube controls until the Worker status endpoint is deployed");
  for (const token of [
    'url.searchParams.get("youtube")',
    'account_changed:',
    'channel_already_linked:',
    'Your YouTube channel is connected.',
    'window.history.replaceState',
  ]) assert.ok(app.includes(token), "Account panel is missing YouTube outcome handling: " + token);
});

test("YouTube discovery remains metadata-only and cannot enter Blogger-native video playback", () => {
  assert.ok(blogger.includes("/api/public/posts?maxResults="));
  assert.equal(blogger.includes("/api/public/feed?maxResults="), false, "YouTube discovery must not restore the legacy single-Blogger public feed");
  assert.ok(blogger.includes("parseFeedEntries"));
  assert.ok(blogger.includes("bloggerVideoDeliveryUrl"));
  assert.ok(blogger.includes('host==="www.blogger.com"&&url.pathname==="/video.g"&&!!url.searchParams.get("token")'));
  assert.ok(blogger.includes("if(direct||native)return url.href;return undefined"));
  const delivery=blogger.slice(blogger.indexOf("function bloggerVideoDeliveryUrl"),blogger.indexOf("function isBloggerDirectVideoUrl"));
  assert.ok(delivery.includes("if(direct||native)return url.href;return undefined"));
  assert.equal(delivery.includes("youtube-nocookie.com")||delivery.includes("youtube.com/embed")||delivery.includes("vimeo.com/video"),false,"YouTube and Vimeo player URLs must never enter the Blogger-native playback allowlist");
  assert.equal(blogger.includes("youtube-nocookie.com") || blogger.includes("youtube.com/embed") || blogger.includes("vimeo.com/video"), false);
  assert.ok(blogger.includes("/api/public/videos?maxResults="));
  assert.ok(blogger.includes('posts=(await parseFeedEntries(feed?.entry||[],apiBase,true)).filter(post=>post.provider==="blogger"&&isBloggerHostedVideoUrl(post.video)'),"the dedicated video inventory must resolve and contain only verified Blogger-hosted videos");
});
