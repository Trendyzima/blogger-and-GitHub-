import test from "node:test";
import assert from "node:assert/strict";
import { isBloggerVideoPost } from "../worker/video-classification.ts";

test("classifies Blogger native player markup and Blogger CDN video files",()=>{
 for(const content of [
  '<video controls src="https://blogger.googleusercontent.com/video/clip.mp4"></video>',
  '<video><source src="https://bp.blogspot.com/video/clip.webm" type="video/webm"></video>',
  '<iframe src="https://www.blogger.com/video.g?token=SignedBloggerToken123456"></iframe>',
  '<iframe class="b-hbp-video b-uploaded"></iframe>',
  '<object class="BLOG_video_class" contentid="123"></object>',
  '<a href="https://blogger.googleusercontent.com/video/clip.ogv">Watch</a>'
 ]) assert.equal(isBloggerVideoPost({content}),true,content);
});

test("does not classify YouTube, Vimeo or third-party binaries as canonical Blogger videos",()=>{
 for(const content of [
  '<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>',
  '<iframe src="https://player.vimeo.com/video/123"></iframe>',
  '<video src="https://cdn.example.test/clip.mp4"></video>',
  '<a href="https://cdn.example.test/clip.mp4">Watch</a>',
  '<iframe src="https://evil-youtube.com/embed/abcdefghijk"></iframe>',
  '<iframe src="https://youtube.com.evil.test/embed/abcdefghijk"></iframe>'
 ]) assert.equal(isBloggerVideoPost({content}),false,content);
});

test("classifies structured Blogger video media only when its URL belongs to Blogger",()=>{
 assert.equal(isBloggerVideoPost({mediaContent:[{type:"video/mp4",url:"https://blogger.googleusercontent.com/video/a.mp4"}]}),true);
 assert.equal(isBloggerVideoPost({"media$content":[{mimeType:"video/webm",url:"https://bp.blogspot.com/video/a.webm"}]}),true);
 assert.equal(isBloggerVideoPost({attachments:[{mimeType:"video/quicktime",url:"https://cdn.example.test/a.mov"}]}),false);
 assert.equal(isBloggerVideoPost({attachments:[{mimeType:"video/mp4",url:"https://cdn.example.test/a.mp4"}]}),false);
});

test("does not classify image-only or text-only posts as videos",()=>{
 assert.equal(isBloggerVideoPost({content:'<img src="photo.mp4.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<audio><source src="https://cdn.example.test/audio.ogg" type="audio/ogg"></audio>'}),false);
 assert.equal(isBloggerVideoPost({content:'<img src="https://cdn.example.test/photo.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<p>My new article about video editing</p>'}),false);
 assert.equal(isBloggerVideoPost(null),false);
});
