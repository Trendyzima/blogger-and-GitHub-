import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isWritableBloggerRole } from "../worker/blogger-access.ts";

const worker = readFileSync("worker/index.ts", "utf8");

test("only Blogger ADMIN and AUTHOR roles qualify as writable destinations", () => {
  for (const role of ["ADMIN", "AUTHOR", "admin", " author "]) assert.equal(isWritableBloggerRole(role), true, role);
  for (const role of ["READER", "reader", "", null, undefined, "OWNER", "EDITOR", "unknown"]) assert.equal(isWritableBloggerRole(role), false, String(role));
});

test("OAuth callback, legacy recovery and manual refresh reject read-only Blogger blogs", () => {
  assert.equal((worker.match(/isWritableBloggerRole\(blog\.role\)/g) || []).length, 3);
  assert.equal((worker.match(/e\.DB\.batch\(\[e\.DB\.prepare\("UPDATE connected_blogs SET role='REVOKED' WHERE user_id=\?"\)/g) || []).length, 4, "OAuth, legacy recovery, manual refresh and identity-binding enforcement must atomically revoke stale roles without deleting linked metadata");
  assert.doesNotMatch(worker, /DELETE FROM connected_blogs WHERE user_id=\?/,"Blogger refresh must not cascade-delete media or publishing history");
  assert.equal((worker.match(/if\(!Array\.isArray\((?:data|blogData)\.items\)\)/g) || []).length, 3, "an invalid Blogger response must never erase existing connections");
  assert.match(worker, /String\(blog\.role\)\.trim\(\)\.toUpperCase\(\)/);
});

test("publishing, media, profile identity, video sync and public ingestion enforce writable roles", () => {
  assert.match(worker, /connected_blogs WHERE blog_id=\? AND user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /WHERE cb\.blog_id<>\? AND upper\(cb\.role\) IN \('ADMIN','AUTHOR'\)/);
  assert.match(worker, /connected_blogs WHERE user_id=\? AND blog_id<>\? AND upper\(role\) IN \('ADMIN','AUTHOR'\) ORDER BY COALESCE/);
});

console.log("Blogger role and ownership boundaries passed.");

