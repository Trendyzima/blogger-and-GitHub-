import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

test("Home leads with compact timeline controls and a low-friction composer", () => {
  const toolbar = main.indexOf('<section className="feed-toolbar">');
  const tabs = main.indexOf('<section className="feed-tabs home-category-tabs"');
  const composer = main.indexOf('<section className="composer">');
  const firstRun = main.indexOf('<section className="first-run-nudge"');
  const stories = main.indexOf('<StoriesPanel apiBase={API_BASE}');
  const posts = main.indexOf('className="posts-list"');
  assert.ok(toolbar >= 0 && tabs > toolbar, "Home heading and For you/Following controls should lead");
  assert.ok(composer > tabs, "Composer should follow the feed controls");
  assert.ok(firstRun > composer, "Compact first-run guidance must not displace the composer");
  assert.ok(stories > composer, "Real Stories must follow the composer");
  assert.ok(posts > composer, "The public timeline must follow the composer");
  assert.match(main, /page==="home"\?"HOME"/);
  assert.match(main, /page==="home"&&!activeCustomFeed\?"Home"/);
  assert.match(main, /view===\"latest\"&&!activeFeedId&&homeCategory===\"All\"\?\"selected\"/);
  assert.match(main, /view==="following"\?"selected"/);
  for (const category of ["News", "Fashion", "Sports", "Entertainment"]) assert.ok(main.includes(category), "Home should retain " + category + " feed filter");
  assert.match(main, /visibleHomeFeed=React\.useMemo/);
  assert.match(main, /No \{homeCategory\.toLowerCase\(\)\} posts in this feed window yet/);
});

test("large discovery modules stay off the primary Home timeline", () => {
  assert.doesNotMatch(main, /page==="home"&&view==="latest"&&!activeFeedId&&<HomeDiscovery/);
  assert.match(main, /\(page==="explore"\|\|page==="news"\|\|page==="sports"\)&&<DeferredSectionBoundary[^>]*><React\.Suspense/);
  const homeStart = main.indexOf('{page==="home"&&<DeferredSectionBoundary sectionName="Stories">');
  const exploreStart = main.indexOf('{(page==="explore"||page==="news"||page==="sports")&&<DeferredSectionBoundary');
  assert.ok(homeStart >= 0 && exploreStart > homeStart, "Home and Explore route boundaries must be present");
  const homeRoute = main.slice(homeStart, exploreStart);
  assert.doesNotMatch(homeRoute, /<HomeDiscovery\b/, "HomeDiscovery must stay off the primary Home timeline");
  assert.match(main, /page==="explore"&&<DeferredSectionBoundary sectionName="Home discovery"[^]*?<HomeDiscovery\b/, "Explore must retain complementary discovery modules");
  assert.equal([...main.matchAll(/<ExploreStudio\b/g)].length, 1, "Explore must mount one unified discovery experience");
  assert.equal(main.split('(page==="explore"||page==="news"||page==="sports")&&<DeferredSectionBoundary').length - 1, 1, "Explore, News and Sports must share one discovery boundary; Home discovery stays separate.");
});

test("composer remains wired to the existing authenticated publish flow", () => {
  assert.match(main, /className="composer"[^]*?onClick=\{openComposer\}/);
  assert.match(main, /const openComposer=\(\)=>/);
});
