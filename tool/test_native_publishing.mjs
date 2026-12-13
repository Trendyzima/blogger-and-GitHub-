import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=path=>readFileSync(path,"utf8");
const worker=read("worker/index.ts");
const federation=read("worker/federation.ts");
const app=read("src/main.tsx");
const schema=read("worker/schema.sql");
const migration=read("worker/migrations/20261213_testagram_native_posts.sql");
const runtimeDocs=read("docs/FEDERATION_RUNTIME.md");
const mediaDocs=read("docs/MEDIA_STORAGE.md");

test("native post storage is independent of Blogger identity and binary storage",()=>{
 for(const source of [schema,migration]){
  assert.match(source,/CREATE TABLE IF NOT EXISTS testagram_native_posts/);
  assert.match(source,/UNIQUE\(owner_id,idempotency_key\)/);
  assert.match(source,/payload_hash TEXT NOT NULL/);
 }
 const table=schema.slice(schema.indexOf("CREATE TABLE IF NOT EXISTS testagram_native_posts"));
 assert.doesNotMatch(table,/blog_id|blogger_post_id|storage_provider/);
});

test("native publishing route is owner-authenticated, bounded, idempotent and provider-independent",()=>{
 const start=worker.indexOf('if(p==="/api/native/posts"&&r.method==="POST")');
 const end=worker.indexOf('if(p==="/api/posts"&&r.method==="POST")',start);
 assert.ok(start>=0&&end>start);
 const route=worker.slice(start,end);
 for(const token of ["current(r,e)","readBoundedRequestBody(r,32*1024)","generalAudienceTextAllowed","Idempotency-Key","payload_hash","testagram_native_posts","visibility","invalidateBloggerPublicPostsCache"])assert.ok(route.includes(token),token);
 for(const forbidden of ["connected_blogs","oauth_credentials","accessToken(","bloggerApiUrl(","gmail.googleapis.com"])assert.ok(!route.includes(forbidden),forbidden);
 assert.match(route,/status:\s*201/);
 assert.match(route,/mediaSupport:"text-only"/);
});

test("shared public feed merges native and Blogger posts without leaking private profiles",()=>{
 const start=worker.indexOf('if(p==="/api/public/posts"&&r.method==="GET")');
 const end=worker.indexOf('if(p==="/api/public/feed"&&r.method==="GET")',start);
 const route=worker.slice(start,end);
 assert.ok(route.includes("WITH all_posts AS"));
 assert.ok(route.includes("FROM blogger_public_posts"));
 assert.ok(route.includes("FROM testagram_native_posts"));
 assert.ok(route.includes("n.status='published'"));
 assert.ok(route.includes("n.visibility='public'"));
 assert.ok(route.includes("COALESCE(c.is_private,0)=0"));
 assert.ok(route.includes("ORDER BY published_at DESC,post_key DESC"));
 assert.ok(route.includes('__testagram_public_posts","v4"'));
 assert.ok(worker.includes("public-topics/v2"));
 assert.ok(worker.includes("FROM testagram_native_posts n JOIN users u"));
});

test("ActivityPub explicitly federates native posts while preserving Blogger publishing",()=>{
 const start=federation.indexOf("async function publishLocalPost(");
 const end=federation.indexOf("export async function handleFederationRequest",start);
 const fn=federation.slice(start,end);
 assert.ok(fn.includes("FROM testagram_native_posts"));
 assert.ok(fn.includes("nativePost ? null"));
 assert.ok(fn.includes("Only a public Testagram-native post or a Blogger post"));
 assert.ok(fn.includes("services.accessToken(user.id)"));
 assert.ok(fn.includes("mediaStorage: nativePost ? \"testagram-origin\" : \"blogger\""));
});

test("composer defaults to Testagram origin and exposes Blogger only as an optional destination",()=>{
 assert.ok(app.includes('useState<"testagram"|"blogger">("testagram")'));
 assert.ok(app.includes('fetch(API_BASE+"/api/native/posts"'));
 assert.ok(app.includes('option value="testagram">Testagram — independent origin'));
 assert.ok(app.includes('option value="blogger">Blogger — connected destination'));
 assert.ok(app.includes('draftPublishDestination==="testagram"'));
 assert.ok(app.includes('Share this public post to the Fediverse'));
 assert.ok(app.includes('draftPublishDestination==="blogger"?<section className="compose-media-studio"'));
 assert.ok(app.includes("provider-neutral, verified storage layer"));
});

test("documentation states the new origin model and honest media boundary",()=>{
 assert.match(runtimeDocs,/Testagram-native posts/);
 assert.match(runtimeDocs,/Blogger post/);
 assert.match(mediaDocs,/Testagram-native/);
 assert.match(mediaDocs,/text posts and articles/);
});
