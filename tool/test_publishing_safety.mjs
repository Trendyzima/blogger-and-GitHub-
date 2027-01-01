import test from "node:test";
import { readFileSync } from "node:fs";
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

test("accepts real HTTPS WebVTT caption tracks nested inside Blogger-hosted videos, including four-letter BCP 47 language subtags", () => {
  const captions = "https://captions.example.org/reels/clip-en.vtt?version=2";
  const content = `<video controls playsinline src="${image}"><track kind="captions" src="${captions}" srclang="en" label="English" default></video>`;
  assert.equal(validateBloggerPostInput({ blogId, title: "Accessible Reel", content }).ok, true);
  const scriptLanguage = `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/zh.vtt" srclang="zh-Hant" label="Traditional Chinese"></video>`;
  assert.equal(validateBloggerPostInput({ blogId, title: "BCP 47 Reel", content: scriptLanguage }).ok, true);
});

test("rejects unsafe, malformed, detached or ambiguous WebVTT tracks", () => {
  const unsafe = [
    `<video controls playsinline src="${image}"><track kind="captions" src="http://captions.example.org/en.vtt" srclang="en" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.srt" srclang="en" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="metadata" src="https://captions.example.org/en.vtt" srclang="en" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.vtt" srclang="bad language" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" srclang="en" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.vtt" label="English"></video>`,
    `<track kind="captions" src="https://captions.example.org/en.vtt" srclang="en" label="English">`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.vtt" srclang="en" label="English" default><track kind="captions" src="https://captions.example.org/sw.vtt" srclang="sw" label="Kiswahili" default></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en-1.vtt" srclang="en" label="English"><track kind="captions" src="https://captions.example.org/en-2.vtt" srclang="en" label="English alternate"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/iw.vtt" srclang="iw" label="Hebrew"><track kind="captions" src="https://captions.example.org/he.vtt" srclang="he" label="Hebrew alternate"></video>`,
    `<video controls playsinline src="${image}">${["en","sw","fr","de","es","it","pt","ar","ja"].map((language,i)=>`<track kind="captions" src="https://captions.example.org/${i}.vtt" srclang="${language}" label="Language ${i}">`).join("")}</video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.vtt" src="https://captions.example.org/other.vtt" srclang="en" label="English"></video>`,
    `<video controls playsinline src="${image}"><track kind="captions" src="https://captions.example.org/en.vtt" srclang="en" label="English" onload="alert(1)"></video>`
  ];
  for (const content of unsafe) assert.equal(validateBloggerPostInput({ blogId, title: "Unsafe captions", content }).ok, false, content);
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

test("Blueski composer presents the connected member-owned Blogger blog as the publishing destination", () => {
  const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
  assert.match(main, /Blogger publishing destination/);
  assert.match(main, /connectedBlogs\.map\(blog=>/);
  assert.match(main, /publish to your own connected Blogger blog/);
  assert.doesNotMatch(main, /choose YouTube or Blogger as the publishing destination/);
  assert.doesNotMatch(main, /YouTube is an optional secondary destination/);
  assert.doesNotMatch(main, /YouTube remains an optional secondary video destination/);
  assert.doesNotMatch(main, /YouTube videos are uploaded in resumable/);
});

test("Blogger post writes carry a stable marker and unknown publishes reconcile without replay", () => {
  const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /publishMarker="tgpub_"/);
  assert.match(worker, /const publishLabels=\[\.\.\.b\.labels\]\.slice\(0,sourceMediaDraft\?18:19\)\.concat\(publishMarker/);
  assert.match(worker, /buildDualRouteBloggerPostMetadata/);
  assert.match(worker, /publishBloggerViaVps\(e/);
  assert.match(worker, /attempt\?\.status==="unknown"\)\{/);
  assert.match(worker, /lookup\.searchParams\.set\("labels",publishMarker\)/);
  assert.match(worker, /lookup\.searchParams\.set\("status",b\.draft\?"DRAFT":"LIVE"\)/);
  assert.match(worker, /api\.searchParams\.set\("status","DRAFT"\)/);
  assert.match(worker, /url\.searchParams\.set\("status","DRAFT"\)/);
  assert.match(worker, /findByStatus=async\(status:"DRAFT"\|"LIVE"\)/);
  assert.match(worker, /api\.searchParams\.set\("status",requestedStatus\)/);
  assert.match(worker, /draftListUrl\.searchParams\.set\("status",requestedStatus\)/);
  assert.match(worker, /endpoint\.searchParams\.set\("status","LIVE"\)/);
  assert.match(worker, /item\.labels\.includes\(publishMarker\)/);
  assert.match(worker, /recoveredStatements\.push\(e\.DB\.prepare\("UPDATE publish_requests SET status='succeeded'/);
  assert.match(worker, /reconciliation:"pending"/);
  assert.match(worker, /reconciliation:"duplicate_marker"/);
});
