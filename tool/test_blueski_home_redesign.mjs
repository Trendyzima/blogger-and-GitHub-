import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const stories = readFileSync(new URL("../src/stories.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/stories.css", import.meta.url), "utf8");
const globalCss = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const homeCss = readFileSync(new URL("../src/home-feed-experience.css", import.meta.url), "utf8");

test("Home prioritizes the social timeline and keeps destination catalogues off the feed", () => {
  assert.doesNotMatch(main, /page==="home"&&<HomeFeatureMosaic/);
  assert.match(main, /\(page==="explore"\|\|page==="news"\|\|page==="sports"\)&&<DeferredSectionBoundary sectionName=\{page==="news"\?"News discovery":page==="sports"\?"Sports discovery":"Explore Studio"\}>/);
  assert.match(main, /className="feed-tabs home-category-tabs"/);
  assert.match(main, /aria-label="Choose your feed"/);
  const tabsStart = main.indexOf('<section className="feed-tabs home-category-tabs"');
  const tabsEnd = main.indexOf('</section>', tabsStart);
  const primaryTabs = main.slice(tabsStart, tabsEnd);
  assert.equal((primaryTabs.match(/<button\b/g) || []).length, 8, "Home exposes all eight standard feed destinations in one horizontal rail");
  assert.match(primaryTabs, />For you</);
  assert.match(primaryTabs, />Following</);
  assert.doesNotMatch(primaryTabs, /home-feed-more-select/, "Feed navigation must not use a select control");
  assert.doesNotMatch(primaryTabs, /option value="more"|More feeds|home-feed-more-rail/, "Home must not hide feed destinations in a dropdown or nested tray");
  assert.match(primaryTabs, />Testagram</);
  assert.match(primaryTabs, />Federated</);
  assert.match(primaryTabs, /\["News","Fashion","Sports","Entertainment"\]\.map\(category=>/);
  assert.match(primaryTabs, />Saved(?: posts)?</);

  assert.doesNotMatch(main, /className="first-run-card"/);
  assert.match(main, /className="first-run-nudge"/);
});

test("Stories composer is collapsed by default and explicitly expandable", () => {
  assert.match(stories, /const \[composerOpen, setComposerOpen\] = React\.useState\(false\)/);
  assert.match(stories, /aria-expanded=\{composerOpen\}/);
  assert.match(stories, /composerOpen && signedIn && <form className="blueski-story-composer"/);
  assert.match(stories, /blueski-story-own/);
  assert.match(css, /Home-first Stories: keep the rail light/);
});

test("Story failures are human-readable and retryable without hiding the feed", () => {
  assert.match(stories, /Stories are taking a break\. Your home feed is still available\./);
  assert.match(stories, /className="blueski-story-status"/);
  assert.match(stories, /Try again/);
  assert.match(stories, /setError\(\/internal server error\|/);
  assert.doesNotMatch(stories, /setError\(message\)/, "Raw server error text must not be exposed as the Story status");
});

test("first-run guidance is a compact inline nudge rather than a feature panel", () => {
  assert.match(main, /className="first-run-nudge"/);
  assert.doesNotMatch(main, /first-run-actions/);
  assert.match(globalCss, /\.first-run-nudge\{display:flex/);
  assert.match(globalCss, /first-run-nudge-dismiss/);
});

console.log("Blueski compact feed-first Home contract passed.");


test("Home uses an editorial social-feed hierarchy rather than a control-panel layout", () => {
  assert.match(main, /import "\.\/home-feed-experience\.css";/);
  assert.match(homeCss, /\.main-feed\[data-page="home"\]/);
  assert.match(homeCss, /\.home-category-tabs/);
  assert.match(homeCss, /\.stories-panel\{[\s\S]*?order:3/);
  assert.match(homeCss, /\.composer\{[\s\S]*?order:5/);
  assert.match(homeCss, /\.posts-list/);
  assert.match(homeCss, /\.page-grid:has\(\.main-feed\[data-page="home"\]\)/);
  assert.match(homeCss, /\.left-rail\{display:none\}/);
  assert.match(homeCss, /\.right-rail/);
  assert.match(homeCss, /@media\(max-width:760px\)/);
  assert.match(homeCss, /data-theme="dark"/);
  assert.match(homeCss, /prefers-reduced-motion:reduce/);
});
