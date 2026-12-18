import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isWritableBloggerRole, normalizeBloggerBlogUrl } from "../worker/blogger-access.ts";

const worker = readFileSync("worker/index.ts", "utf8");
const access = readFileSync("worker/blogger-access.ts", "utf8");
const deployWorkflow = readFileSync(".github/workflows/deploy-worker.yml", "utf8");

test("only Blogger ADMIN and AUTHOR roles qualify as writable destinations", () => {
  for (const role of ["ADMIN", "AUTHOR", "admin", " author "]) assert.equal(isWritableBloggerRole(role), true, role);
  for (const role of ["READER", "reader", "", null, undefined, "OWNER", "EDITOR", "unknown"]) assert.equal(isWritableBloggerRole(role), false, String(role));
});


test("Blogger blog discovery accepts HTTP URLs and safely normalizes Blogger-hosted blogs", () => {
  assert.equal(normalizeBloggerBlogUrl("http://legacy-example.blogspot.com/"), "https://legacy-example.blogspot.com/");
  assert.equal(normalizeBloggerBlogUrl("http://buzz.blogger.com/"), "https://buzz.blogger.com/");
  assert.equal(normalizeBloggerBlogUrl("https://creator.example/blog"), "https://creator.example/blog");
  assert.equal(normalizeBloggerBlogUrl("http://creator.example/blog"), "http://creator.example/blog");
  assert.equal(normalizeBloggerBlogUrl("javascript:alert(1)"), null);
  assert.equal(normalizeBloggerBlogUrl("ftp://creator.example/blog"), null);
  assert.equal(normalizeBloggerBlogUrl("https://user:pass@creator.example/blog"), null);
});


test("Blogger account discovery follows every page and rejects broken pagination", async () => {
  const { collectBloggerPages } = await import("../worker/blogger-access.ts");
  const calls = [];
  const pages = await collectBloggerPages(async token => {
    calls.push(token);
    if (!token) return { items: [{id:"1"}, {id:"2"}], nextPageToken:"page-2" };
    if (token === "page-2") return { items: [{id:"3"}], nextPageToken:"page-3" };
    return { items: [{id:"4"}] };
  });
  assert.deepEqual(calls, ["", "page-2", "page-3"]);
  assert.deepEqual(pages.map(item => item.id), ["1", "2", "3", "4"]);
  await assert.rejects(() => collectBloggerPages(async token => ({items:[],nextPageToken:token ? "repeat" : "repeat"})), /pagination_loop/);
  let page = 0;
  await assert.rejects(() => collectBloggerPages(async () => ({items:[],nextPageToken:"next-" + (++page)}), 2), /page_limit_exceeded/);
});

test("OAuth callback, legacy recovery and manual refresh reject read-only Blogger blogs", () => {
  assert.equal((worker.match(/isWritableBloggerRole\(blog\.role\)/g) || []).length, 1, "shared discovery persistence enforces writable roles for every OAuth path");
  assert.equal((worker.match(/normalizeBloggerBlogUrl\(blog\.url\)!==null/g) || []).length, 1, "shared discovery persistence safely normalizes HTTP and HTTPS blog URLs");
  assert.equal((worker.match(/persistConnectedBloggerBlogs\(e,/g) || []).length, 3, "OAuth, legacy recovery and manual refresh must persist the complete discovered account blog list");
  assert.doesNotMatch(worker, /DELETE FROM connected_blogs WHERE user_id=\?/,"Blogger refresh must not cascade-delete media or publishing history");
  const identityGuard = worker.slice(worker.indexOf("async function enforceBloggerIdentityBinding"), worker.indexOf("async function accessToken"));
  assert.match(identityGuard, /e\.DB\.batch\(\[/);
  assert.match(identityGuard, /UPDATE connected_blogs SET role='REVOKED' WHERE user_id=\?/);
  assert.match(worker, /collectBloggerPages<BloggerBlogRecord>/, "all account pages must be collected before existing links are changed");
  const persistence = worker.slice(worker.indexOf("async function persistConnectedBloggerBlogs"), worker.indexOf("async function rateLimited"));
  assert.ok(persistence.indexOf("for(let offset=0;") < persistence.indexOf("UPDATE connected_blogs SET role='REVOKED'"), "all discovered blog upsert batches must succeed before stale links are revoked");
  assert.match(access, /blog_list_pagination_loop/);
  assert.match(access, /blog_list_page_limit_exceeded/);
  assert.match(worker, /String\(blog\.role\)\.trim\(\)\.toUpperCase\(\)/);
});

test("publishing, media, profile identity, video sync and public ingestion enforce writable roles", () => {
  assert.match(worker, /connected_blogs WHERE blog_id=\? AND user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /WHERE cb\.blog_id<>\? AND \(\? IS NULL OR cb\.user_id=\?\) AND upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /connected_blogs WHERE user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\) ORDER BY COALESCE/);
});

console.log("Blogger role and ownership boundaries passed.");



test("production Blogger sync inventory stays within D1 compound-select limits", () => {
  const start = deployWorkflow.indexOf("Report privacy-safe Blogger synchronization inventory");
  const end = deployWorkflow.indexOf("Deploy Cloudflare Worker", start);
  assert.ok(start >= 0 && end > start, "the production inventory runs before Worker deployment");
  const inventory = deployWorkflow.slice(start, end);
  const queries = inventory.split("\n").filter(line => line.includes("npx wrangler d1 execute") && line.includes("SELECT"));
  assert.equal(queries.length, 3, "two four-metric inventory queries and one onboarding summary query are expected");
  for (const query of queries) assert.ok((query.match(/UNION ALL/g) || []).length <= 3, "D1 inventory query must contain at most four SELECT terms");
  assert.doesNotMatch(inventory, /SELECT\\s+(?:user_id|email|blog_name|access_token)/i, "diagnostics must never emit member identifiers or tokens");
});
