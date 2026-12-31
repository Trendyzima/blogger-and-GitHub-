import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { safeFederatedMediaUrl, safeBloggerMediaUrl } from "../src/federation-media-url.ts";

const feedCard = readFileSync(new URL("../src/federated-feed-card.tsx", import.meta.url), "utf8");

test("allows ordinary public HTTPS Fediverse media hosts", () => {
  assert.equal(safeFederatedMediaUrl("https://media.mastodon.social/files/photo.jpg"),
    "https://media.mastodon.social/files/photo.jpg");
  assert.equal(safeFederatedMediaUrl("https://cdn.example.org:443/video.mp4"),
    "https://cdn.example.org/video.mp4");
});

test("rejects local, private-network and IP-literal media targets", () => {
  for (const value of [
    "http://media.example.org/photo.jpg",
    "https://localhost/photo.jpg",
    "https://127.0.0.1/photo.jpg",
    "https://10.0.0.2/photo.jpg",
    "https://192.168.1.20/photo.jpg",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/photo.jpg",
    "https://printer.local/photo.jpg",
    "https://service.internal/photo.jpg",
    "https://service.example/photo.jpg",
    "https://service.arpa/photo.jpg",
    "https://127.0.0.1.nip.io/photo.jpg",
    "https://192.168.1.20.sslip.io/photo.jpg",
    "https://localhost.localtest.me/photo.jpg",
    "https://media.example.org:8443/photo.jpg",
    "https://user:pass@media.example.org/photo.jpg"
  ]) assert.equal(safeFederatedMediaUrl(value), "", value);
});

test("only verified Blogger media hosts are eligible for automatic rendering", () => {
  assert.equal(safeBloggerMediaUrl("https://blogger.googleusercontent.com/img/a/photo.png"),
    "https://blogger.googleusercontent.com/img/a/photo.png");
  assert.equal(safeBloggerMediaUrl("https://1.bp.blogspot.com/img/a/photo.png"),
    "https://1.bp.blogspot.com/img/a/photo.png");
  assert.equal(safeBloggerMediaUrl("https://www.blogger.com/video.g?token=public-video-token"),
    "https://www.blogger.com/video.g?token=public-video-token");
  for (const value of [
    "https://media.mastodon.social/files/photo.jpg",
    "http://blogger.googleusercontent.com/photo.jpg",
    "https://user:pass@blogger.googleusercontent.com/photo.jpg",
    "https://blogger.googleusercontent.com:8443/photo.jpg",
    "https://127.0.0.1.nip.io/photo.jpg"
  ]) assert.equal(safeBloggerMediaUrl(value), "", value);
});

test("does not treat an invalid or relative URL as a media origin", () => {
  for (const value of ["", "/media/photo.jpg", "javascript:alert(1)", "data:image/png;base64,abc", "not a URL"]) {
    assert.equal(safeFederatedMediaUrl(value), "", value);
  }
});

test("remote media is consent-gated while verified Blogger copies remain eligible", () => {
  assert.match(feedCard, /function safeBloggerMediaUrl/);
  assert.match(feedCard, /safeBloggerMediaUrl\(post\.avatarUrl/);
  assert.match(feedCard, /Remote avatar not loaded for privacy/);
  assert.match(feedCard, /Remote media is not loaded automatically for privacy/);
  assert.match(feedCard, /FederatedRemoteAttachment/);
  assert.match(feedCard, /src=\{item\.url\}/);
  assert.match(feedCard, /setRemoteVideoLoaded\(true\)/);
  assert.ok(feedCard.includes('attachment.storage==="blogger"'));
  assert.ok(feedCard.includes('if(kind==="video"&&!loaded)'), "Blogger and non-Blogger federated videos must require explicit consent");
  assert.ok(feedCard.indexOf('if(kind==="video"&&!loaded)')<feedCard.indexOf('if(bloggerUrl&&kind==="video"'), "consent must precede Blogger player branches");
  assert.ok(feedCard.includes("remoteVideoLoaded ? <UnifiedVideoPlayer"));
  assert.ok(!feedCard.includes("bloggerVideoUrl || remoteVideoLoaded"));
});
