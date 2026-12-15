import test from "node:test";
import assert from "node:assert/strict";
import { hasBloggerNativeVideoMarkup, isBloggerNativeVideoUrl, extractBloggerNativeVideoPlayerUrl } from "../src/blogger-video.ts";

const token = "A".repeat(40);
const player = (origin = "creator.blogspot.com") => "https://www.blogger.com/video.g?token=" + token + "&origin=" + origin;

test("recognizes legacy Blogger object player markup", () => {
  assert.equal(hasBloggerNativeVideoMarkup('<object class="BLOG_video_class" id="BLOG_video-1"></object>'), true);
});

test("recognizes current Blogger iframe player markup", () => {
  assert.equal(hasBloggerNativeVideoMarkup('<iframe class="b-hbp-video b-uploaded" src="' + player() + '"></iframe>'), true);
});

test("recognizes embedded native player markup and rejects unrelated frames", () => {
  assert.equal(hasBloggerNativeVideoMarkup('<embed class="b-hbp-video" src="' + player() + '">'), true);
  assert.equal(hasBloggerNativeVideoMarkup('<iframe class="youtube-player" src="https://www.youtube.com/embed/abcdefghijk"></iframe>'), false);
});

test("validates only canonical HTTPS Blogger token player URLs", () => {
  assert.equal(isBloggerNativeVideoUrl(player()), true);
  assert.equal(isBloggerNativeVideoUrl("http://www.blogger.com/video.g?token=" + token), false);
  assert.equal(isBloggerNativeVideoUrl("https://evil.example/video.g?token=" + token), false);
  assert.equal(isBloggerNativeVideoUrl("https://www.blogger.com/video.g?token=x"), false);
});

test("extracts a Blogger iframe player and preserves its token", () => {
  const html = '<iframe class="b-hbp-video b-uploaded" src="' + player() + '"></iframe>';
  assert.equal(extractBloggerNativeVideoPlayerUrl(html, "creator.blogspot.com"), player());
});

test("extracts a nested object embed player and decodes HTML ampersands", () => {
  const html = '<object class="BLOG_video_class"><param name="movie" value="' + player() + '"><embed src="' + player() + '"></object>';
  assert.equal(extractBloggerNativeVideoPlayerUrl(html, "creator.blogspot.com"), player());
});

test("accepts a canonical token-only Blogger player URL when Blogger omits the optional origin parameter", () => {
  const html = '<iframe class="b-hbp-video" src="https://www.blogger.com/video.g?token=' + token + '"></iframe>';
  assert.equal(extractBloggerNativeVideoPlayerUrl(html, "creator.blogspot.com"), "https://www.blogger.com/video.g?token=" + token);
});

test("rejects player tokens bound to a different Blogger post origin", () => {
  const html = '<iframe class="b-hbp-video" src="' + player("attacker.blogspot.com") + '"></iframe>';
  assert.equal(extractBloggerNativeVideoPlayerUrl(html, "creator.blogspot.com"), null);
});
