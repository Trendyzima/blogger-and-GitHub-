import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const component = read("../src/bookmark-collections.tsx");
const main = read("../src/main.tsx");
const css = read("../src/bookmark-collections.css");
const worker = read("../worker/index.ts");

test("web History mounts private bookmark collections alongside canonical saved posts", () => {
  assert.match(main, /import \{ BookmarkCollections \} from "\.\/bookmark-collections"/);
  assert.match(main, /<BookmarkCollections apiBase=\{API_BASE\}/);
  assert.match(main, /savedPosts=\{saved\.map/);
  assert.match(main, /onOpenPost=\{key=>void openPostByKey\(key\)\}/);
});

test("collection UI uses owner-authenticated API operations and private-only semantics", () => {
  for (const token of [
    "/api/bookmark-collections",
    "method: \"POST\"",
    "method: \"PATCH\"",
    "method: \"DELETE\"",
    "/items?",
    "next_cursor",
    "has_more",
    "credentials: \"include\"",
    "cache: \"no-store\"",
    "Only you can see them",
    "Search titles, text and tags",
    "Private note",
    "Add to collection",
    "Load more posts",
  ]) assert.ok(component.includes(token), "Missing bookmark collection UI contract: " + token);
  assert.match(worker, /INSERT INTO saved_post_collections\(id,owner_id,name,description,visibility\) VALUES\(\?,\?,\?,\?,'private'\)/);
  const schema = read("../worker/schema.sql");
  assert.match(schema, /saved_post_collections[^;]*visibility TEXT NOT NULL DEFAULT 'private' CHECK\(visibility='private'\)/);
});

test("collection UI is responsive, accessible and avoids rendering untrusted HTML", () => {
  assert.match(component, /aria-label="Private bookmark collections"/);
  assert.match(component, /role="alert"/);
  assert.match(component, /replace\(\/<\[\^>\]\*>\/g/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /\.bookmark-collection-grid/);
});
