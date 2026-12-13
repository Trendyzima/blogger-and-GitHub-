import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateNativePostInput, validateBloggerPostInput } from "../worker/publishing.ts";

const read=path=>readFileSync(path,"utf8");
const worker=read("worker/index.ts");
const schema=read("worker/schema.sql");
const composer=read("src/main.tsx");

test("native text posts validate without a Blogger blog ID",()=>{
 const result=validateNativePostInput({provider:"testagram",title:"Hello Testagram",content:"<p>A native post.</p>",labels:["community"]});
 assert.equal(result.ok,true);
 if(result.ok)assert.deepEqual(result.value.labels,["community"]);
});

test("native publishing rejects empty, oversized and unsafe content",()=>{
 assert.equal(validateNativePostInput({title:"",content:"<p>Text</p>"}).ok,false);
 assert.equal(validateNativePostInput({title:"A".repeat(301),content:"<p>Text</p>"}).ok,false);
 assert.equal(validateNativePostInput({title:"Unsafe",content:"<script>alert(1)</script>"}).ok,false);
});

test("native publishing does not accept unverified media attachments",()=>{
 for(const content of [
  '<p><img src="https://blogger.googleusercontent.com/example.jpg"/></p>',
  '<p><video controls src="https://blogger.googleusercontent.com/example.mp4"></video></p>',
  '<p><iframe src="https://www.blogger.com/video.g?token=abcdefgh"></iframe></p>'
 ])assert.equal(validateNativePostInput({title:"Media",content}).ok,false);
});

test("native post storage is provider-independent and indexed for public feed reads",()=>{
 assert.ok(schema.includes("CREATE TABLE IF NOT EXISTS testagram_native_posts"));
 assert.ok(schema.includes("UNIQUE(owner_id,idempotency_key)"));
 assert.ok(schema.includes("idx_testagram_native_posts_feed"));
 assert.ok(worker.includes('provider==="testagram"'));
 assert.ok(worker.includes("INSERT OR IGNORE INTO testagram_native_posts"));
 assert.ok(worker.includes("FROM testagram_native_posts WHERE status='published'"));
});

test("public feed merges Blogger and native posts while preserving profile privacy",()=>{
 assert.ok(worker.includes("FROM blogger_public_posts UNION ALL SELECT post_key,title,content_html,labels_json,published_at,updated_at AS source_updated_at,owner_id FROM testagram_native_posts"));
 assert.ok(worker.includes("WHERE COALESCE(c.is_private,0)=0 ORDER BY p.published_at DESC"));
});

test("composer offers native text publishing when no Blogger destination is connected",()=>{
 assert.ok(composer.includes("testagram:native-publish-attempt:"));
 assert.ok(composer.includes('provider:"testagram"'));
 assert.ok(composer.includes("Published directly to Testagram"));
 assert.ok(composer.includes("hasValidDraftBlog"));
});
