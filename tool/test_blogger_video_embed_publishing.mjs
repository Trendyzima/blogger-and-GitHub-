import test from "node:test";
import assert from "node:assert/strict";
import { validateBloggerPostInput } from "../worker/publishing.ts";

const base = {
  blogId: "1234567890123456789",
  title: "A video from Testagram",
  labels: ["community"],
  draft: false,
};

test("accepts a Blogger-native video player embed in a published Testagram post", () => {
  const result = validateBloggerPostInput({
    ...base,
    content: '<p>Watch this moment</p><p><iframe src="https://www.blogger.com/video.g?token=abcdef1234567890" allowfullscreen></iframe></p>',
  });
  assert.equal(result.ok, true);
});

test("rejects spoofed, non-HTTPS, credentialed and malformed Blogger video embeds", () => {
  const bad = [
    "https://www.blogger.com.evil.example/video.g?token=abcdef1234567890",
    "http://www.blogger.com/video.g?token=abcdef1234567890",
    "https://user:pass@www.blogger.com/video.g?token=abcdef1234567890",
    "https://www.blogger.com/video.g?token=x",
    "https://www.blogger.com/other?token=abcdef1234567890",
    "https://evil.example/video.g?token=abcdef1234567890",
  ];
  for (const src of bad) {
    const result = validateBloggerPostInput({ ...base, content: '<iframe src="' + src + '" allowfullscreen></iframe>' });
    assert.equal(result.ok, false, src);
  }
});

test("rejects empty Blogger iframes and active iframe attributes", () => {
  for (const content of [
    "<iframe></iframe>",
    '<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890" onload="alert(1)"></iframe>',
    '<iframe src="https://www.blogger.com/video.g?token=abcdef1234567890" srcdoc="<script>alert(1)</script>"></iframe>',
  ]) {
    assert.equal(validateBloggerPostInput({ ...base, content }).ok, false, content);
  }
});

test("keeps Blogger-hosted direct media and images accepted", () => {
  const result = validateBloggerPostInput({
    ...base,
    content: '<p><img src="https://blogger.googleusercontent.com/img/photo.jpg" alt="Photo"/></p><p><video controls playsinline src="https://blogger.googleusercontent.com/video/clip.mp4"></video></p>',
  });
  assert.equal(result.ok, true);
});

