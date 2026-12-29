import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8");
const migration = readFileSync(new URL("../worker/migrations/20261229_private_bookmark_collections.sql", import.meta.url), "utf8");

assert.match(worker, /async function listSavedPosts\(/);
assert.match(worker, /JOIN blogger_post_owners b ON b\.post_key=s\.post_key/);
assert.match(worker, /JOIN testagram_native_posts n ON n\.post_key=s\.post_key/);
assert.match(worker, /JOIN federation_objects fo ON fo\.object_id=s\.post_key AND fo\.deleted=0 AND fo\.visibility='public'/);
assert.match(worker, /NOT EXISTS\(SELECT 1 FROM user_blocks ub/);
assert.match(worker, /COALESCE\(pc\.is_private,0\)=0/);
assert.match(worker, /ORDER BY saved\.saved_at DESC,saved\.post_key DESC LIMIT \?/);
assert.match(worker, /if\(p===\"\/api\/bookmarks\"&&r\.method===\"GET\"\)/);
assert.match(worker, /return json\(\{data,bookmarks:data\.posts\.map/);
assert.match(worker, /if\(p===\"\/api\/bookmark-collections\"&&r\.method===\"GET\"\)/);
assert.match(worker, /if\(p===\"\/api\/bookmark-collections\"&&r\.method===\"POST\"\)/);
assert.match(worker, /saved_post_collection_items/);
assert.match(worker, /json_each\(ci\.tags_json\)/);
assert.match(worker, /bookmarksPreserved:true/);
assert.match(worker, /DELETE FROM saved_post_collection_items WHERE post_key=\?/);

for (const source of [schema, migration]) {
  assert.match(source, /saved_post_collections/);
  assert.match(source, /saved_post_collection_items/);
  // SQL formatting is intentionally not part of the contract: accept compact
  // schema.sql and formatted migration DDL while enforcing the same private-only invariant.
  assert.match(source, /visibility\s*TEXT\s*NOT\s*NULL\s*DEFAULT\s*'private'\s*CHECK\s*\(\s*visibility\s*=\s*'private'\s*\)/i);
  assert.match(source, /idx_saved_post_collection_items_order/);
}
assert.match(migration, /deleting a collection never deletes the underlying saved_posts records/i);
const collectionRoutes = worker.slice(
  worker.indexOf('if(p==="/api/bookmark-collections"&&r.method==="GET")'),
  worker.indexOf('if(p==="/api/saved-searches"&&r.method==="GET")')
);
assert.ok(collectionRoutes.length > 0, "Bookmark collection routes must remain present");
assert.equal(collectionRoutes.split("readBoundedRequestBody(r,8*1024)").length-1,4,
  "Every collection mutation route must enforce the 8 KB request-body bound");
assert.match(worker, /bookmark-collection-items-write:/);
console.log("Private bookmark collections: canonical route, cursor pagination, privacy, tags, search, lifecycle and schema contracts passed.");
