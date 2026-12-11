import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync(new URL("../src/action-hub.tsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("../src/action-hub.css", import.meta.url), "utf8");
test("global action hub exposes the unified product surfaces", () => {
  for (const label of ["Home timeline", "Explore", "Search everything", "Create a post", "Watch videos", "Messages", "Notifications", "Questions & answers", "Communities", "Custom feeds", "Marketplace", "Fediverse", "Lists & starter packs", "Settings", "All posts", "Your profile", "Saved posts", "Mentions", "Community Pages", "Photos & media", "Video history", "Creator Studio", "Moderation", "About Testagram"]) {
    assert.ok(component.includes(label), "Missing action: " + label);
  }
});
test("route changes reveal the mobile navigation after deep-link navigation", () => {
  assert.match(main, /const sync=\(\)=>\{setMobileNavHidden\(false\);setPage\(pageFromHash\(\)\)/);
});
test("action hub is keyboard reachable, searchable and responsive", () => {
  assert.match(component, /metaKey\s*\|\|\s*event\.ctrlKey/);
  assert.match(component, /event\.key\.toLowerCase\(\)\s*===\s*"k"/);
  assert.match(component, /role="dialog"/);
  assert.match(component, /role="combobox"/);
  assert.match(component, /aria-activedescendant/);
  assert.match(component, /event.key === "ArrowDown"/);
  assert.match(component, /event.key === "ArrowUp"/);
  assert.match(component, /event.key === "Enter"/);
  assert.match(component, /aria-selected=\{index === activeIndex\}/);
  assert.match(component, /aria-modal="true"/);
  assert.match(component, /handleDialogKeyDown/);
  assert.match(component, /event.key !== "Tab"/);
  assert.match(component, /document.activeElement === first/);
  assert.match(component, /document.activeElement === last/);
  assert.match(component, /focusReturn.current.focus\(\)/);
  assert.match(component, /aria-haspopup="dialog"/);
  assert.match(component, /aria-expanded=\{open\}/);
  assert.match(component, /document.body.style.overflow = "hidden"/);
  assert.match(component, /action.id !== "moderation" \|\| isModerator/);
  assert.match(stylesheet, /@media\(max-width:720px\)/);
  assert.match(stylesheet, /bottom:146px/);
  assert.match(stylesheet, /prefers-reduced-motion/);
});
