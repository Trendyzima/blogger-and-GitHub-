import test from "node:test";
import assert from "node:assert/strict";
import { isBloggerVideoPost } from "../worker/video-classification.ts";

test("classifies native video markup and supported provider embeds",()=>{
 for(const content of [
  '<video controls src="https://cdn.example.test/clip.mp4"></video>',
  '<video><source src="clip.webm" type="video/webm"></video>',
  '<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>',
  '<iframe src="https://www.blogger.com/video.g?token=abc"></iframe>',
  '<iframe class="b-hbp-video b-uploaded"></iframe>',
  '<object class="BLOG_video_class" contentid="123"></object>',
  '<iframe src="https://player.vimeo.com/video/123"></iframe>',
  '<a href="https://cdn.example.test/clip.ogv">Watch</a>'
 ]) assert.equal(isBloggerVideoPost({content}),true,content);
});

test("classifies structured Blogger video media without requiring HTML markers",()=>{
 assert.equal(isBloggerVideoPost({mediaContent:[{type:"video/mp4",url:"https://cdn.example.test/a"}]}),true);
 assert.equal(isBloggerVideoPost({"media$content":[{mimeType:"video/webm",url:"https://cdn.example.test/a"}]}),true);
 assert.equal(isBloggerVideoPost({attachments:[{mimeType:"video/quicktime",url:"https://cdn.example.test/a"}]}),true);
});

test("recognizes canonical YouTube watch links and rejects lookalike provider hosts",()=>{
 assert.equal(isBloggerVideoPost({content:'<a href="https://www.youtube.com/watch?v=abcdefghijk">Watch on YouTube</a>'}),true);
 assert.equal(isBloggerVideoPost({content:'<iframe src="https://m.youtube.com/embed/abcdefghijk"></iframe>'}),true);
 assert.equal(isBloggerVideoPost({content:'<a href="https://www.youtube.com/shorts/abcdefghijk">Watch short</a>'}),true);
 assert.equal(isBloggerVideoPost({content:'<a href="https://www.youtube.com/@creator">Creator channel</a>'}),false);
 assert.equal(isBloggerVideoPost({content:'<iframe src="https://evil-youtube.com/embed/abcdefghijk"></iframe>'}),false);
 assert.equal(isBloggerVideoPost({content:'<iframe src="https://youtube.com.evil.test/embed/abcdefghijk"></iframe>'}),false);
});

test("does not classify image-only or text-only posts as videos",()=>{
 assert.equal(isBloggerVideoPost({content:'<img src="photo.mp4.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<audio><source src="https://cdn.example.test/audio.ogg" type="audio/ogg"></audio>'}),false);
 assert.equal(isBloggerVideoPost({content:'<img src="https://cdn.example.test/photo.jpg">'}),false);
 assert.equal(isBloggerVideoPost({content:'<p>My new article about video editing</p>'}),false);
 assert.equal(isBloggerVideoPost(null),false);
});
