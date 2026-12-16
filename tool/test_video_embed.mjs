import test from "node:test";
import assert from "node:assert/strict";
import { resolveTrustedVideoEmbed } from "../src/video-embed.ts";

test("Blogger tokenized video.g is the only embedded video provider", () => {
  const blogger = resolveTrustedVideoEmbed("https://www.blogger.com/video.g?token=qa-native-video-token-123456&origin=blogger.com", false, "https://testagram.site");
  assert.equal(blogger?.provider, "Blogger");
  assert.equal(blogger?.url, "https://www.blogger.com/video.g?token=qa-native-video-token-123456&origin=blogger.com");
  assert.equal(blogger?.watchUrl, blogger?.url);
});

test("YouTube and Vimeo URLs are never converted into player embeds", () => {
  for (const url of [
    "https://www.youtube.com/watch?v=QbVid123456",
    "https://youtu.be/QbVid123456",
    "https://www.youtube-nocookie.com/embed/QbVid123456",
    "https://vimeo.com/123456789",
    "https://player.vimeo.com/video/123456789",
  ]) assert.equal(resolveTrustedVideoEmbed(url, false, "https://testagram.site"), null, url);
});

test("Blogger embed rejects insecure, credentialed, ported and malformed URLs", () => {
  for (const url of [
    "http://www.blogger.com/video.g?token=qa-native-video-token-123456",
    "https://user:pass@www.blogger.com/video.g?token=qa-native-video-token-123456",
    "https://www.blogger.com:8443/video.g?token=qa-native-video-token-123456",
    "https://evil.example/video.g?token=qa-native-video-token-123456",
    "https://www.blogger.com/video.g?token=short",
  ]) assert.equal(resolveTrustedVideoEmbed(url, false, "https://testagram.site"), null, url);
});
