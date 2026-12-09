import test from "node:test";
import assert from "node:assert/strict";
import { validateBloggerPostInput } from "../worker/publishing.ts";

const blogId = "1886380885620318522";
const image = "https://blogger.googleusercontent.com/img/a/AVvXsExample";

test("accepts a bounded text post with normalized labels", () => {
  const result = validateBloggerPostInput({ blogId, title: "Hello Testagram", content: "<p>Hello world</p>", labels: ["#Kenya", "Kenya", "community"] });
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value.labels, ["Kenya", "community"]);
});

test("accepts Blogger-hosted image and video markup", () => {
  const result = validateBloggerPostInput({ blogId, title: "Media post", content: `<p>Photos</p><img src="${image}" alt="A landscape"><video controls playsinline src="${image}"></video>` });
  assert.equal(result.ok, true);
});

test("accepts only Blogger-native video iframe embeds", () => {
  const nativeVideo = "https://www.blogger.com/video.g?token=abcdef1234567890";
  const allowed = validateBloggerPostInput({
    blogId, title: "Native video", content: `<p>Watch this</p><iframe src="${nativeVideo}" title="Blogger video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen=""></iframe>`,
  });
  assert.equal(allowed.ok, true);
  for (const src of [
    "https://evil.example/video.g?token=abcdef1234567890",
    "https://www.blogger.com.evil.example/video.g?token=abcdef1234567890",
    "http://www.blogger.com/video.g?token=abcdef1234567890",
    "https://www.blogger.com/video.g?token=x",
  ]) {
    assert.equal(validateBloggerPostInput({ blogId, title: "Unsafe video", content: `<iframe src="${src}"></iframe>` }).ok, false, src);
  }
});

test("rejects script, untrusted iframe, event-handler and unsupported markup", () => {
  for (const content of [
    "<p>hello</p><script>alert(1)</script>",
    '<p onclick="alert(1)">hello</p>',
    '<iframe src="https://example.com"></iframe>',
    '<p><img src="https://evil.example/image.jpg"></p>',
    '<a href="javascript:alert(1)">click</a>',
    '<svg onload="alert(1)"></svg>'
  ]) {
    assert.equal(validateBloggerPostInput({ blogId, title: "Unsafe", content }).ok, false, content);
  }
});

test("enforces post title, body, label and blog ID bounds", () => {
  assert.equal(validateBloggerPostInput({ blogId: "abc", title: "Title", content: "<p>Body</p>" }).ok, false);
  assert.equal(validateBloggerPostInput({ blogId, title: "", content: "<p>Body</p>" }).ok, false);
  assert.equal(validateBloggerPostInput({ blogId, title: "x".repeat(301), content: "<p>Body</p>" }).ok, false);
  assert.equal(validateBloggerPostInput({ blogId, title: "Title", content: "<p>" + "x".repeat(100001) + "</p>" }).ok, false);
  assert.equal(validateBloggerPostInput({ blogId, title: "Title", content: "<p>Body</p>", labels: Array(21).fill("tag") }).ok, false);
});

test("rejects malformed post objects and non-boolean draft flags", () => {
  assert.equal(validateBloggerPostInput(null).ok, false);
  assert.equal(validateBloggerPostInput({ blogId, title: "Title", content: "<p>Body</p>", draft: "yes" }).ok, false);
});
