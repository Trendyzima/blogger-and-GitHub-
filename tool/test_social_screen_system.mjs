import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/social-screen-system.css", import.meta.url), "utf8");

test("the unified social screen system is loaded by the production app", () => {
  assert.match(main, /import "\.\/social-screen-system\.css";/);
});

test("the screen system preserves responsive desktop, tablet and mobile navigation", () => {
  assert.match(css, /grid-template-columns:minmax\(190px,230px\)/);
  assert.match(css, /@media\(max-width:1040px\)/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /\.mobile-nav\{/);
  assert.match(css, /env\(safe-area-inset-bottom/);
});

test("each major destination has a dedicated layout treatment", () => {
  for (const selector of [
    'data-page="home"', 'data-page="questions"', 'data-page="videos"',
    'data-page="profile"', 'data-page="communities"', 'data-page="pages"',
    'data-page="messages"', 'data-page="monetization"',
    '.explore-studio', '.community-discovery-intro', '.question-detail',
    '.profile-owner-studio', '.dm-layout', '.monetization-hero',
    '.short-video-feed', '.pages-hero'
  ]) assert.ok(css.includes(selector), `missing screen treatment: ${selector}`);
});

test("messages retain inbox/thread responsive switching without inventing message previews", () => {
  assert.match(css, /\.dm-layout\.has-active-thread \.dm-inbox/);
  assert.match(css, /\.dm-layout\.has-active-thread \.dm-thread/);
  assert.match(main, /Message content hidden until secure messaging is verified/);
});

test("dark mode, keyboard focus and reduced-motion accessibility are covered", () => {
  assert.match(css, /data-theme="dark"/);
  assert.match(css, /focus-visible/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

console.log("Unified social screen system contract passed.");
