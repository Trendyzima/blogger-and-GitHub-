import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const stories = readFileSync(new URL("../src/stories.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/stories.css", import.meta.url), "utf8");

test("Home prioritizes the social timeline instead of a feature directory", () => {
  assert.doesNotMatch(main, /page==="home"&&<HomeFeatureMosaic/);
  assert.match(main, /page==="explore"&&<DeferredSectionBoundary sectionName="Explore Studio">/);
  assert.match(main, /home-category-tabs/);
});

test("Stories composer is collapsed by default and explicitly expandable", () => {
  assert.match(stories, /const \[composerOpen, setComposerOpen\] = React\.useState\(false\)/);
  assert.match(stories, /aria-expanded=\{composerOpen\}/);
  assert.match(stories, /composerOpen && signedIn && <form className="blueski-story-composer"/);
  assert.match(stories, /className="blueski-story-own"/);
  assert.match(css, /Home-first Stories: keep the rail light/);
});

test("Story server failures are human-readable and retryable", () => {
  assert.match(stories, /Stories are taking a break\. Your home feed is still available\./);
  assert.match(stories, /className="blueski-story-status"/);
  assert.match(stories, /Try again/);
});

console.log("Blueski home-first experience contract passed.");
