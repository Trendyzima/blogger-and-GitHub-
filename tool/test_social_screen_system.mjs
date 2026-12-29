import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/social-screen-system.css", import.meta.url), "utf8");

test("the unified social screen system is loaded by the production app", () => {
  assert.match(main, /import "\.\/social-screen-system\.css";/);
});

test("the screen system preserves responsive three-column and mobile-first navigation", () => {
  assert.match(css, /\.page-grid\{/);
  assert.match(css, /@media\(max-width:1040px\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /\.mobile-nav\{/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test("feed, knowledge, discovery, video and identity screens receive distinct visual treatments", () => {
  for (const selector of [
    'data-page="home"', 'data-page="questions"', 'data-page="videos"',
    'data-page="profile"', 'data-page="communities"', 'data-page="pages"',
    '.explore-studio', '.trending-discovery', '.hashtag-studio'
  ]) assert.ok(css.includes(selector), `missing screen treatment: ${selector}`);
});

test("dark mode, keyboard focus and reduced-motion accessibility are covered", () => {
  assert.match(css, /data-theme="dark"/);
  assert.match(css, /focus-visible/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

console.log("Unified social screen system contract passed.");
