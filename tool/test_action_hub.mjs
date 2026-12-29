import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync(new URL("../src/action-hub.tsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("../src/action-hub.css", import.meta.url), "utf8");
const mosaic = readFileSync(new URL("../src/home-feature-mosaic.tsx", import.meta.url), "utf8");
const mosaicStyles = readFileSync(new URL("../src/home-feature-mosaic.css", import.meta.url), "utf8");
test("discovery stays on Home while community, personal and creator destinations move to Explore", () => {
  for (const label of ["Explore", "Search everything", "Trending", "All posts", "Watch videos", "Topics & hashtags", "Photos & media", "Communities", "Community Pages", "People", "Questions & answers", "Custom feeds", "Fediverse", "Lists & starter packs", "Home timeline", "Your profile", "Messages", "Notifications", "Saved posts", "Mentions", "Video history", "Marketplace", "Creator Studio", "Moderation", "Settings", "About Testagram"]) {
    assert.ok(mosaic.includes(label), "Missing destination definition: " + label);
  }
  for (const label of ["Explore", "Search everything", "Watch videos", "Messages", "Notifications", "Communities", "Community Pages", "Settings", "All posts", "Your profile", "Saved posts", "Mentions", "Video history", "Creator Studio", "About Testagram"]) {
    assert.ok(!component.includes(label), "Navigation destination must not remain in floating actions: " + label);
  }
  for (const label of ["Create a post", "Refresh current feed", "Switch appearance"]) assert.ok(component.includes(label), "Missing quick action: " + label);
  assert.doesNotMatch(main, /page==="home"&&<HomeFeatureMosaic/);
  assert.match(main, /page==="explore"\|\|page==="news"\|\|page==="sports"\)\&\&<DeferredSectionBoundary sectionName=\{page==="news"\?"News discovery":page==="sports"\?"Sports discovery":"Explore Studio"\}>[\s\S]*?<ExploreStudio/);\n  assert.match(main, /page==="explore"\&\&<DeferredSectionBoundary sectionName="Home discovery">[\s\S]*?<HomeDiscovery/);
  assert.match(main, /page==="home"&&<DeferredSectionBoundary sectionName="Stories">/);
  assert.match(mosaic, /EXPLORER_GROUPS/);
  assert.match(mosaic, /export function ExploreDestinationDirectory/);
  assert.ok(main.includes("isModerator={!!accountUser?.isModerator}/>"));
  assert.match(mosaic, /onNavigate\(feature\.page\)/);
  assert.match(mosaic, /feature\.page !== "moderation" \|\| isModerator/);
  assert.match(mosaicStyles, /explore-destination-groups/);
  assert.match(mosaicStyles, /@media\(max-width:760px\)/);
});
test("route changes reveal the mobile navigation after deep-link navigation", () => {
  assert.match(main, /const sync=\(\)=>\{const route=parseTestagramHash\(location\.hash\);setMobileNavHidden\(false\);setRouteRevision\(value=>value\+1\);if\(route\.page!=="search"/);
});
test("action hub is keyboard reachable, searchable and responsive", () => {
  assert.match(component, /metaKey\s*\|\|\s*event\.ctrlKey/);
  assert.match(component, /event\.key\.toLowerCase\(\)\s*===\s*"k"/);
  assert.match(component, /role="dialog"/);
  assert.match(component, /role="combobox"/);
  assert.match(component, /aria-activedescendant/);
  assert.match(component, /event\.key === "ArrowDown"/);
  assert.match(component, /event\.key === "ArrowUp"/);
  assert.match(component, /event\.key === "Enter"/);
  assert.match(component, /aria-selected=\{index === activeIndex\}/);
  assert.match(component, /aria-modal="true"/);
  assert.match(component, /handleDialogKeyDown/);
  assert.match(component, /event\.key !== "Tab"/);
  assert.match(component, /document\.activeElement === first/);
  assert.match(component, /document\.activeElement === last/);
  assert.match(component, /focusReturn\.current\.focus\(\)/);
  assert.match(component, /aria-haspopup="dialog"/);
  assert.match(component, /aria-expanded=\{open\}/);
  assert.match(component, /document\.body\.style\.overflow = "hidden"/);
  assert.match(stylesheet, /@media\(max-width:720px\)/);
  assert.match(stylesheet, /\.testagram-action-launcher\{display:none\}/);
  assert.match(stylesheet, /prefers-reduced-motion/);
});
