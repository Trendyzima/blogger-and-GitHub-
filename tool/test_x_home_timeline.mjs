import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

test("Home leads with the X-style timeline controls and composer", () => {
  const toolbar = main.indexOf('<section className="feed-toolbar">');
  const tabs = main.indexOf('<section className="feed-tabs home-category-tabs"');
  const composer = main.indexOf('<section className="composer">');
  const firstRun = main.indexOf('<section className="first-run-card"');
  const stories = main.indexOf('<section className="stories-panel">');
  const posts = main.indexOf('className="posts-list"');
  assert.ok(toolbar >= 0 && tabs > toolbar, "Home heading and For you/Following tabs should lead");
  assert.ok(composer > tabs, "Composer should immediately follow the feed controls");
  assert.ok(firstRun > composer, "First-run onboarding must not displace the composer");
  assert.ok(stories > composer, "Community highlights must follow the composer");
  assert.ok(posts > composer, "The public timeline must follow the composer");
  assert.match(main, /page==="home"\?"HOME"/);
  assert.match(main, /page==="home"&&!activeCustomFeed\?"Home"/);
  assert.match(main, /view===\"latest\"&&!activeFeedId&&homeCategory===\"All\"\?\"selected\"/);
  assert.match(main, /view==="following"\?"selected"/);
  for (const category of ["News", "Fashion", "Sports", "Entertainment"]) assert.ok(main.includes(category), `Home should expose ${category}`);
  assert.match(main, /visibleHomeFeed=React\.useMemo/);
  assert.match(main, /No \{homeCategory\.toLowerCase\(\)\} posts in this feed window yet/);
});

test("large discovery modules are kept off the primary Home timeline", () => {
  assert.doesNotMatch(main, /page==="home"&&view==="latest"&&!activeFeedId&&<HomeDiscovery/);
  assert.match(main, /page==="explore"&&<DeferredSectionBoundary[^>]*><React\.Suspense/);
  const homeRoute = main.slice(main.indexOf('{page==="home"&&<HomeFeatureMosaic'), main.indexOf('{page==="explore"&&<DeferredSectionBoundary'));
  assert.doesNotMatch(homeRoute, /<HomeDiscovery\b/, "HomeDiscovery must stay off the primary Home timeline");
  assert.match(main, /page==="explore"&&<DeferredSectionBoundary sectionName="Home discovery"[^]*?<HomeDiscovery\b/, "Explore must retain its complementary Home discovery modules");
  assert.equal([...main.matchAll(/<ExploreStudio\b/g)].length, 1, "Explore must mount one unified discovery experience");
  assert.equal(main.split('page==="explore"&&<DeferredSectionBoundary').length - 1, 2, "Explore must have two distinct route-level lazy boundaries");
});

test("composer remains wired to the existing authenticated publish flow", () => {
  assert.match(main, /className="composer"[^]*?onClick=\{openComposer\}/);
  assert.match(main, /const openComposer=\(\)=>/);
});
