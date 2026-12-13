import test from "node:test";
import assert from "node:assert/strict";
import { discoverMyYouTubeVideos, normalizeYouTubeVideo, youtubeVideoUrl } from "../worker/youtube.ts";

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
