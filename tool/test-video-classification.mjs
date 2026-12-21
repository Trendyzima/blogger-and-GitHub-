import test from "node:test";
import assert from "node:assert/strict";
import { isBloggerVideoPost } from "../worker/video-classification.ts";

test("classifies Blogger native player and direct Blogger CDN video markup",()=>{
 for(const content of [
  '<video controls src="https://blogger.googleusercontent.com/video/clip.mp4"></video>',
  '<video><source src="https://bp.blogspot.com/video/clip.webm" type="video/webm"></video>',
  '<iframe src="https://www.blogger.com/video.g?token=abc"></iframe>',
  '<iframe class="b-hbp-video" src="https://www.blogger.com/video.g?token=abc"></iframe>',
  '<object class="BLOG_video_class" data="https://www.blogger.com/video.g?token=abc"></object>',
  '<a href="https://blogger.googleusercontent.com/video/clip.ogv">Watch</a>'
 ]) assert.equal(isBloggerVideoPost({content}),true,content);
});

test("rejects third-party direct video URLs and non-Blogger providers",()=>{
 for(const content of [
  '<video controls src="https://cdn.example.test/clip.mp4"></video>',
  '<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>',
  '<a href="https://www.youtube.com/watch?v=abcdefghijk">Watch</a>',
  '<iframe src="https://player.vimeo.com/video/123"></iframe>',
  '<a href="https://cdn.example.test/clip.ogv">Watch</a>'
 ]) assert.equal(isBloggerVideoPost({content}),false,content);
});

test("structured media is accepted only when its actual URL is Blogger-hosted",()=>{
 assert.equal(isBloggerVideoPost({mediaContent:[{type:"video/mp4",url:"https://blogger.googleusercontent.com/video/a.mp4"}]}),true);
 assert.equal(isBloggerVideoPost({"media$content":[{mimeType:"video/webm",url:"https://bp.blogspot.com/video/a.webm"}]}),true);
 assert.equal(isBloggerVideoPost({attachments:[{mimeType:"video/quicktime",url:"https://cdn.example.test/a.mov"}]}),false);
 assert.equal(isBloggerVideoPost({mediaContent:[{type:"video/mp4",url:"https://attacker.example/a.mp4"}]}),false);
});

test("does not classify image-only, text-only or audio-only posts as videos",()=>{
 assert.equal(isBloggerVideoPost({content:'<img src="photo.mp4.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<audio><source src="https://cdn.example.test/audio.ogg" type="audio/ogg"></audio>'}),false);
 assert.equal(isBloggerVideoPost({content:'<img src="https://blogger.googleusercontent.com/photo.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<p>My new article about video editing</p>'}),false);
 assert.equal(isBloggerVideoPost(null),false);
});

 
test("recognizes Blogger legacy uploaded-video object markers without a direct source URL",()=>{
 for(const content of [
  '<object class="BLOG_video_class" id="BLOG_video-1" contentid="abc123" width="320" height="266"></object>',
  '<iframe class="b-hbp-video b-uploaded" data-contentid="abc123"></iframe>',
  '<embed class="b-hbp-video" data-contentid="abc123">',
  '<div class="BLOG_video_class" id="BLOG_video-1" contentid="abc123"></div>',
  '<video class="BLOG_video_class" data-contentid="abc123"></video>'
 ]) assert.equal(isBloggerVideoPost({content}),true,content);
});
