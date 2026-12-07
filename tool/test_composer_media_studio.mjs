import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("src/main.tsx", "utf8");
const composerCss = readFileSync("src/composer-usability.css", "utf8");
const feedCss = readFileSync("src/quality-polish.css", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const mediaDocs = readFileSync("docs/MEDIA_STORAGE.md", "utf8");

test("composer supports device picker and drag/drop without pretending files were uploaded", () => {
  assert.match(app, /onDragOver=\{e=>\{e\.preventDefault\(\);setMediaDragActive\(true\)\}\}/);
  assert.match(app, /onDrop=\{e=>\{e\.preventDefault\(\);setMediaDragActive\(false\);addLocalMedia\(e\.dataTransfer\.files\)\}\}/);
  assert.match(app, /Preview ready · transfer not started/);
  assert.match(app, /Direct binary upload to Blogger is not enabled in this integration/);
  assert.match(app, /localMedia\.length>0/);
});

test("media picker enforces explicit MIME types, count and byte limits", () => {
  assert.match(app, /image\/jpeg","image\/png","image\/gif","image\/webp","image\/avif/);
  assert.match(app, /video\/mp4","video\/webm","video\/ogg/);
  assert.match(app, /imageFiles\.length>10/);
  assert.match(app, /file\.size>15\*1024\*1024/);
  assert.match(app, /file\.size>100\*1024\*1024/);
  assert.match(app, /50\*1024\*1024/);
  assert.match(app, /URL\.revokeObjectURL/);
});

test("composer switches media mode safely and does not send local-only files to Blogger", () => {
  assert.match(app, /switchComposerType=/);
  assert.match(app, /disabled=\{publishBusy\|\|localMedia\.length>0/);
  assert.match(app, /const clearLocalMedia=/);
  assert.match(app, /idempotency-key/);
});

test("registered Blogger media is loaded when the composer opens and delivered through Testagram", () => {
  assert.match(app, /page!=="media"&&!composerOpen/);
  assert.match(app, /API_BASE\+"\/media\/\+asset\.id/);
  assert.match(worker, /p.startsWith\("\/media\/"\)/);
  assert.match(worker, /storage_provider='blogger'/);
});

test("media studio has responsive dropzone, selection grid and mobile controls", () => {
  for (const token of [".compose-media-dropzone", ".is-dragging", ".compose-local-media-grid", ".compose-registered-media-grid", "@media(max-width:600px)", "prefers-reduced-motion"]) {
    assert.ok(composerCss.includes(token), `missing composer style: ${token}`);
  }
  assert.match(feedCss, /object-fit:contain;object-position:center/);
});

test("storage contract remains Blogger-owned and direct upload remains gated", () => {
  assert.match(worker, /Direct binary uploads are gated/);
  assert.match(worker, /p==="\/api\/upload"&&r\.method==="POST"/);
  assert.match(mediaDocs, /Blogger is the canonical binary store/);
  assert.match(mediaDocs, /Cloudflare D1 stores metadata and stable references only/);
});
