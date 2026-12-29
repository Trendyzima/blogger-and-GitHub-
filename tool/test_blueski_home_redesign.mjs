import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const stories = readFileSync(new URL("../src/stories.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/stories.css", import.meta.url), "utf8");
const globalCss = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const homeCss = readFileSync(new URL("../src/home-feed-experience.css", import.meta.url), "utf8");

test("Home prioritizes the social timeline and exposes feed destinations in one horizontal rail", () => {
  assert.doesNotMatch(main, /page==="home"&&<HomeFeatureMosaic/);
  assert.match(main, /page==="explore"&&<DeferredSectionBoundary sectionName="Explore Studio">/);
  assert.match(main, /className="feed-tabs home-category-tabs"/);
  assert.match(main, /aria-label="Choose your feed"/);
  const tabsStart = main.indexOf('<section className="feed-tabs home-category-tabs"');
  const tabsEnd = main.indexOf('</section>', tabsStart);
  assert.ok(tabsStart >= 0 && tabsEnd > tabsStart, "the Home feed rail must exist");
  const primaryTabs = main.slice(tabsStart, tabsEnd);
  assert.equal((primaryTabs.match(/<button\\b/g) || []).length, 8, "all standard feed destinations must be direct buttons in one rail");
  for (const label of ["For you", "Following", "Testagram", "Federated", "Media", "Saved"]) {
    assert.ok(primaryTabs.includes(">" + label + "</button>"), label + " must be directly reachable");
  }
  for (const category of ["News", "Fashion", "Sports", "Entertainment"]) {
    assert.ok(primaryTabs.includes(category), category + " must remain a direct topic destination");
  }
  assert.doesNotMatch(primaryTabs, /home-feed-more-select|More feeds|<select\\b/, "Home feed destinations must not be hidden in a dropdown");
  assert.match(homeCss, /home-category-tabs[\\s\\S]*?flex-wrap:\\s*nowrap/);
  assert.match(homeCss, /home-category-tabs[\\s\\S]*?overflow-x:\\s*auto/);

  assert.doesNotMatch(main, /className="first-run-card"/);
  assert.match(main, /className="first-run-nudge"/);
});

test("Stories composer is collapsed by default and explicitly expandable", () => {
  assert.match(stories, /const \\[composerOpen, setComposerOpen\\] = React\\.useState\\(false\\)/);
  assert.match(stories, /aria-expanded=\\{composerOpen\\}/);
  assert.match(stories, /composerOpen && signedIn && <form className="blueski-story-composer"/);
  assert.match(stories, /blueski-story-own/);
  assert.match(css, /Home-first Stories: keep the rail light/);
});

test("Story failures are human-readable and retryable without hiding the feed", () => {
  assert.match(stories, /Stories are taking a break\\. Your home feed is still available\\./);
  assert.match(stories, /className="blueski-story-status"/);
  assert.match(stories, /Try again/);
  assert.match(stories, /setError\\(\\/internal server error\\|/);
  assert.doesNotMatch(stories, /setError\\(message\\)/, "Raw server error text must not be exposed as the Story status");
});

test("first-run guidance is a compact inline nudge rather than a feature panel", () => {
  assert.match(main, /className="first-run-nudge"/);
  assert.doesNotMatch(main, /first-run-actions/);
  assert.match(globalCss, /\\.first-run-nudge\\{display:flex/);
  assert.match(globalCss, /first-run-nudge-dismiss/);
});

console.log("Blueski compact feed-first Home contract passed.");

test("Home uses an editorial social-feed hierarchy rather than a control-panel layout", () => {
  assert.match(main, /import "\\.\\/home-feed-experience\\.css";/);
  assert.match(homeCss, /\\.main-feed\\[data-page="home"\\]/);
  assert.match(homeCss, /\\.home-category-tabs/);
  assert.match(homeCss, /\\.stories-panel\\{[\\s\\S]*?order:3/);
  assert.match(homeCss, /\\.composer\\{[\\s\\S]*?order:5/);
  assert.match(homeCss, /\\.posts-list/);
  assert.match(homeCss, /\\.page-grid:has\\(\\.main-feed\\[data-page="home"\\]\\)/);
  assert.match(homeCss, /\\.left-rail\\{display:none\\}/);
  assert.match(homeCss, /\\.right-rail/);
  assert.match(homeCss, /@media\\(max-width:760px\\)/);
  assert.match(homeCss, /data-theme="dark"/);
  assert.match(homeCss, /prefers-reduced-motion:reduce/);
});
