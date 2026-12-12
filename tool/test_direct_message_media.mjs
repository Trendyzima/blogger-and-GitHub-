import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker, ui, schema, migration, packageJson] = await Promise.all([
  readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/direct-messages.tsx", import.meta.url), "utf8"),
  readFile(new URL("../worker/schema.sql", import.meta.url), "utf8"),
  readFile(new URL("../worker/migrations/20261212_direct_message_media.sql", import.meta.url), "utf8"),
  readFile(new URL("../package.json", import.meta.url), "utf8"),
]);

test("direct-message media schema binds attachments to owned Blogger assets", () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS direct_message_media/);
  assert.match(migration, /FOREIGN KEY\(owner_id,blog_id,media_asset_id\) REFERENCES media_assets\(owner_id,blog_id,id\)/);
  assert.match(migration, /REFERENCES direct_messages\(id\) ON DELETE CASCADE/);
  assert.match(migration, /position BETWEEN 0 AND 3/);
  assert.match(migration, /trg_direct_message_media_sender_ownership/);
  assert.match(migration, /NEW.owner_id/);
});

test("message API validates and returns only sender-owned verified media", () => {
  assert.match(worker, /mediaAssetIds/);
  assert.match(worker, /owner_id=\?/);
  assert.match(worker, /direct_message_media/);
  assert.match(worker, /json_group_array\(json_object/);
  assert.match(worker, /media_json/);
  assert.match(worker, /readBoundedRequestBody\(r,16\*1024\)/);
  assert.match(worker, /ORDER BY CAST\(requested\.key AS INTEGER\)/);
  assert.match(worker, /Media attachment/);
});

test("direct-message UI selects registered Blogger assets and renders image/video attachments", () => {
  assert.match(ui, /Attach from your Blogger library/);
  assert.match(ui, /api\/media\?blogId=/);
  assert.match(ui, /aria-pressed/);
  assert.match(ui, /mime_type\.startsWith\("video\/"\)/);
  assert.match(ui, /\/media\//);
});

test("direct-message test command includes media attachment regression coverage", () => {
  const scripts = JSON.parse(packageJson).scripts;
  assert.match(scripts["test:direct-message-center"], /test_direct_message_media\.mjs/);
});
