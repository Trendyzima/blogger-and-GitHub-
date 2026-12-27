import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractBloggerMediaAttachments, isBloggerMediaUrl } from "../worker/federation-media.ts";

const worker = readFileSync("worker/federation.ts", "utf8");
const feedCard = readFileSync("src/federated-feed-card.tsx", "utf8");
const federationPanel = readFileSync("src/federation.tsx", "utf8");
const mediaPolicy = readFileSync("worker/federated-media-ingestion.ts", "utf8");
const mediaUrlPolicy = readFileSync("src/federation-media-url.ts", "utf8");
const feedTypes = readFileSync("src/organic-feed.ts", "utf8");
const appStyles = readFileSync("src/x-social-experience.css", "utf8");

test("outbound ActivityPub attachments include Blogger images and registered Blogger videos", () => {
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

test("verified Blogger copies become visible in the same federated card after status polling", () => {
  assert.match(worker, /SELECT id,source_media_url,source_media_type/);
  assert.match(feedCard, /const verifiedJob = importJobs\.find/);
  assert.match(feedCard, /safeBloggerMediaUrl\(verifiedJob\?\.provider_media_url/);
  assert.match(feedCard, /resolvedAttachments\.every/);
});

test("verified inbound media display accepts only Blogger media hosts", () => {
  assert.equal(isBloggerMediaUrl("https://blogger.googleusercontent.com/img/a/copy.jpg"), true);
  assert.equal(isBloggerMediaUrl("https://bp.blogspot.com/img/a/copy.jpg"), true);
  assert.equal(isBloggerMediaUrl("https://media.example.social/image.jpg"), false);
  assert.equal(isBloggerMediaUrl("http://blogger.googleusercontent.com/img/a/copy.jpg"), false);
});

test("outbound media extraction refuses non-Blogger hosts, HTTP and URL credential tricks", () => {
  const html = `<img src="https://evil.test/photo.jpg"><img src="http://blogger.googleusercontent.com/photo.jpg"><video src="https://user:pass@blogger.googleusercontent.com/clip.mp4"></video><video src="https://blogger.googleusercontent.com:8443/clip.mp4"></video>`;
  assert.deepEqual(extractBloggerMediaAttachments(html), []);
});

test("outbound media attachments are deduplicated and bounded", () => {
  const images = Array.from({ length: 12 }, (_, index) => `<img src="https://blogger.googleusercontent.com/img/${index}.jpg">`).join("");
  const attachments = extractBloggerMediaAttachments(images);
  assert.equal(attachments.length, 8);
  assert.equal(new Set(attachments.map(item => item.url)).size, 8);
});

test("federated discovery includes validated origin references and media in the Home card", () => {
  assert.match(worker, /o\.attachments_json/);
  assert.match(worker, /attachmentRefs\(\{attachment:rawAttachments\}\)/);
  assert.match(worker, /federatedMediaReference\(item\)/);
  assert.match(mediaPolicy, /importRequired: false/);
  assert.match(mediaPolicy, /storagePolicy: "remote-origin" as const/);
  assert.match(feedTypes, /attachments\?: Array/);
  assert.match(feedCard, /federated-discovery-attachments/);
  assert.match(feedCard, /const bloggerUrl = item\.bloggerUrl/);
  assert.match(feedCard, /const verifiedJob = importJobs\.find/);
  assert.match(feedCard, /safeBloggerMediaUrl\(verifiedJob\?\.provider_media_url/);
  assert.match(feedCard, /bloggerUrl && item\.kind === "video" \? <video src=\{bloggerUrl\}/);
  assert.doesNotMatch(feedCard, /<video src=\{item\.url\}/);
  assert.doesNotMatch(feedCard, /<img src=\{item\.url\}/);
  assert.match(feedCard, /Remote media is not loaded automatically for privacy/);
  assert.match(feedCard, /loadedRemoteMedia\[remoteUrl\]/);
  assert.match(feedCard, /setLoadedRemoteMedia\(current =>/);
  assert.match(feedCard, /Loading requests media directly from its originating server/);
  assert.match(feedCard, /referrerPolicy="no-referrer"/);
  assert.match(feedCard, /Load remote \{item.kind\}/);
  assert.match(feedCard, /Import eligible attachments into your connected Blogger blog/);
  assert.match(federationPanel, /loadedRemoteMedia\[attachment.url\]/);
  assert.match(federationPanel, /Load remote image/);
  assert.match(federationPanel, /Origin-hosted by default/);
  assert.match(federationPanel, /referrerPolicy="no-referrer"/);
  assert.match(feedCard, /safeFederatedMediaUrl\(item.url\)/);
  assert.match(federationPanel, /safeFederatedMediaUrl\(attachment.url\)/);
  assert.match(mediaUrlPolicy, /parsed.protocol !== "https:"/);
  assert.match(mediaUrlPolicy, /host.includes\(":"\)/);
  assert.match(mediaUrlPolicy, /localhost\|local\|internal\|test/);

  assert.match(feedCard, /I have permission to redistribute and re-host this media/);
  assert.match(feedCard, /Blogger-hosted copy/);
  assert.match(worker, /loadVerifiedImportedMedia/);
  assert.match(worker, /applyVerifiedImportedMedia/);
  assert.match(appStyles, /\.federated-discovery-attachment video/);
});

test("Blogger post federation extracts registered video MIME and emits video attachments", () => {
  assert.match(worker, /SELECT media_url,mime_type FROM media_assets WHERE owner_id=\? AND blog_id=\?/);
  assert.match(worker, /extractBloggerMediaAttachments\(rawContent,knownMimeByUrl\)/);
});

test("outbound ActivityPub export recognizes only verified Blogger native video player embeds", () => {
  const url = "https://www.blogger.com/video.g?token=public-video-token";
  const attachments = extractBloggerMediaAttachments('<iframe src="'+url+'" title="Native video"></iframe>', { [url]: "video/x-blogger-embed" });
  assert.deepEqual(attachments.map(item => [item.type,item.mediaType,item.url]), [["Document","text/html",url]]);
  assert.deepEqual(extractBloggerMediaAttachments('<iframe src="https://www.blogger.com/blog/posts/12345"></iframe>', {}), []);
});
