import test from "node:test";
import assert from "node:assert/strict";
import { safeFederatedMediaUrl } from "../src/federation-media-url.ts";

test("allows ordinary public HTTPS Fediverse media hosts", () => {
  assert.equal(
    safeFederatedMediaUrl("https://media.mastodon.social/files/photo.jpg"),
    "https://media.mastodon.social/files/photo.jpg"
  );
  assert.equal(
    safeFederatedMediaUrl("https://cdn.example.org:443/video.mp4"),
    "https://cdn.example.org/video.mp4"
  );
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
    "https://media.example.org:8443/photo.jpg",
    "https://user:pass@media.example.org/photo.jpg"
  ]) assert.equal(safeFederatedMediaUrl(value), "", value);
});

test("does not treat an invalid or relative URL as a media origin", () => {
  for (const value of ["", "/media/photo.jpg", "javascript:alert(1)", "data:image/png;base64,abc", "not a URL"]) {
    assert.equal(safeFederatedMediaUrl(value), "", value);
  }
});
