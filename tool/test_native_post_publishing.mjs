import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateNativePostInput, validateBloggerPostInput } from "../worker/publishing.ts";

const read=path=>readFileSync(path,"utf8");
const worker=read("worker/index.ts");
const schema=read("worker/schema.sql");
const composer=read("src/main.tsx");
const federation=read("worker/federation.ts");
const deployWorkflow=read(".github/workflows/deploy-worker.yml");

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
 assert.ok(worker.includes("SELECT post_key,title,content_html,labels_json,published_at,updated_at AS source_updated_at,owner_id,NULL AS blog_id,NULL AS youtube_video_id,NULL AS youtube_thumbnail_url,'testagram' AS provider FROM testagram_native_posts"));
  assert.ok(worker.includes("canonical_url AS post_key,title,'' AS content_html,'[]' AS labels_json,published_at,metadata_refreshed_at AS source_updated_at,owner_id,NULL AS blog_id,video_id AS youtube_video_id,thumbnail_url AS youtube_thumbnail_url,'youtube' AS provider FROM youtube_public_videos"));
 assert.ok(worker.includes("WHERE COALESCE(c.is_private,0)=0 AND (p.provider<>'blogger' OR EXISTS(SELECT 1 FROM connected_blogs cb WHERE cb.user_id=p.owner_id AND cb.blog_id=p.blog_id AND upper(cb.role) IN ('ADMIN','AUTHOR')))"));
 assert.ok(worker.includes("ROW_NUMBER() OVER(PARTITION BY post_key"));
 assert.ok(worker.includes("WHERE feed_rank=1 ORDER BY published_at DESC,post_key DESC LIMIT ? OFFSET ?"));
 assert.ok(worker.includes("COUNT(DISTINCT p.post_key)"));
});

test("ActivityPub accepts native Testagram posts without requesting a Blogger token",()=>{
 assert.ok(federation.includes("SELECT id,title,content_html,published_at FROM testagram_native_posts WHERE post_key=? AND owner_id=? AND status='published'"));
 assert.ok(federation.includes("Only a published post owned by your account can be federated"));
 assert.ok(federation.includes('mediaStorage: owner ? "blogger" : "testagram"'));
});

test("composer fails closed until the deployed Worker advertises native publishing",()=>{
 assert.ok(worker.includes('p==="/api/capabilities"&&r.method==="GET"'));
 assert.ok(worker.includes("nativeTextPublishing:true"));
 assert.ok(composer.includes('fetch(API_BASE+"/api/capabilities"'));
 assert.ok(composer.includes("data?.capabilities?.nativeTextPublishing===true"));
 assert.ok(composer.includes("if(!nativeTextPublishingAvailable){setDraftMessage("));
});

test("composer offers native text publishing when no Blogger destination is connected",()=>{
 assert.ok(composer.includes("testagram:native-publish-attempt:"));
 assert.ok(composer.includes('provider:"testagram"'));
 assert.ok(composer.includes("Published directly to Testagram"));
 assert.ok(composer.includes("hasValidDraftBlog"));
});

test("Blogger media finalization accepts only a well-formed verified source asset reference",()=>{
 const valid={blogId:"123456789012345",title:"A media post",content:"<p>Caption</p>",labels:[],sourceMediaAssetId:"med_abcdefghijkl"};
 assert.equal(validateBloggerPostInput(valid).ok,true);
 assert.equal(validateBloggerPostInput({...valid,sourceMediaAssetId:"not-an-asset"}).ok,false);
});

test("combined Blogger publishing updates the exact verified media draft instead of creating a second post",()=>{
 assert.ok(worker.includes("resolveCanonicalBloggerMediaDraft"));
 assert.ok(worker.includes("method:\"PATCH\""));
 assert.ok(worker.includes("/publish"));
 assert.ok(worker.includes("sourceMediaAssetId"));
 assert.ok(worker.includes("bloggerMediaSourceStatements"));
 assert.ok(worker.includes("INSERT INTO blogger_media_sources"));
 assert.ok(worker.includes("mediaReferences.some(reference=>reference.url===sourceMediaDraft.mediaUrl)"));
 assert.ok(composer.includes("sourceMediaAssetId:canonicalMediaAssetId"));
 assert.ok(composer.includes('capabilitiesData?.capabilities?.combinedTextAndMediaPublishing!==true'));
 assert.ok(composer.includes("keep this composer open and retry after the service update"));
 assert.ok(composer.includes("draftCanonicalMediaAssetId&&mediaItems.some(item=>item.assetId===draftCanonicalMediaAssetId)"));
});

test("publishing capabilities advertise working text and Blogger media paths without claiming direct video upload",()=>{
 assert.ok(worker.includes("nativeTextPublishing:true"));
 assert.ok(worker.includes("nativeMediaPublishing:true"));
 assert.ok(worker.includes("bloggerImagePublishing:true"));
 assert.ok(worker.includes("bloggerVideoPublishing:true"));
 assert.ok(worker.includes("bloggerVideoDirectUpload:false"));
 assert.ok(worker.includes("bloggerVideoEditorHandoff:true"));
 assert.ok(worker.includes("combinedTextAndMediaPublishing:true"));
 assert.ok(worker.includes('mediaStorage:"creator-owned-blogger"'));
});

test("production Worker release gate requires the complete creator-owned Blogger media contract",()=>{
 for(const token of [
  ".capabilities.nativeTextPublishing == true",
  ".capabilities.nativeMediaPublishing == true",
  ".capabilities.bloggerImagePublishing == true",
  ".capabilities.bloggerVideoPublishing == true",
  ".capabilities.bloggerVideoDirectUpload == false",
  ".capabilities.bloggerVideoEditorHandoff == true",
  ".capabilities.combinedTextAndMediaPublishing == true",
  '.capabilities.mediaStorage == "creator-owned-blogger"'
 ]) assert.ok(deployWorkflow.includes(token),token);
 assert.ok(!deployWorkflow.includes(".capabilities.nativeMediaPublishing == false"));
 assert.ok(!deployWorkflow.includes("native-text-only publishing contract"));
});

test("Blogger composer supports verified images and editor-mediated native videos alongside post text",()=>{
 const orchestrator=read("src/media-upload-orchestrator.ts");
 const picker=read("src/BloggerMediaPicker.tsx");
 assert.ok(composer.includes("prepareBloggerMediaUpload({apiBase:API_BASE,blogId:draftBlogId,file:item.file"));
 assert.ok(composer.includes("draftBody.split(/\\r?\\n/)"));
 assert.ok(composer.includes("uniqueImageUrls.map(url=>"));
 assert.ok(composer.includes("videoHtml"));
 assert.ok(picker.includes('pending&&pending.deliveryMode==="blogger_editor"'));
 assert.ok(picker.includes('deliveryMode!=="blogger_editor"'));
 assert.ok(picker.includes("Use Blogger's Insert {pending.mediaType} control"));
 assert.ok(picker.includes("pending.mediaType"));
 assert.ok(orchestrator.includes('deliveryMode: "blogger_editor"'));
});


test("Blogger quote publication verifies the visible original and persists server-authoritative attribution",()=>{
 assert.ok(worker.includes("SELECT p.title,COALESCE(NULLIF(u.display_name,''),'Testagram member') AS author FROM blogger_public_posts p"));
 assert.ok(worker.includes("FROM testagram_native_posts p JOIN users u"));
 assert.ok(worker.includes("The original post is unavailable or not visible to you"));
 assert.ok(worker.includes("COALESCE(pc.is_private,0)=0 OR u.id=? OR EXISTS(SELECT 1 FROM follows"));
 assert.ok(worker.includes("user_blocks blocked"));
 assert.ok(worker.includes('quoteTitle=(target.title||\"\").trim().slice(0,300)'));
 assert.ok(worker.includes('quoteAuthor=(target.author||\"Testagram member\").trim().slice(0,160)'));
 assert.ok(worker.includes("bind(result.url,me.id,b.quoteOf,quoteTitle,quoteAuthor)"));
 assert.ok(schema.includes("quote_post_key TEXT PRIMARY KEY REFERENCES blogger_post_owners(post_key)"));
});
