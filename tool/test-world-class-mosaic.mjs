import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const design = readFileSync(new URL("../src/world-class-experience.css", import.meta.url), "utf8");
const discovery = readFileSync(new URL("../src/home-discovery.tsx", import.meta.url), "utf8");
const mosaic = readFileSync(new URL("../src/content-mosaic.css", import.meta.url), "utf8");

assert.match(main, /import "\.\/world-class-experience\.css"/, "The shared experience layer must be loaded after the product theme");
assert.match(main, /<ExploreStudio/, "The unified Explore discovery surface must remain mounted");
assert.match(main, /page==="explore"&&<DeferredSectionBoundary sectionName="Home discovery"[^]*?<HomeDiscovery\b/, "Explore must retain complementary Home discovery beside one Explore Studio mount");
assert.doesNotMatch(main.slice(main.indexOf('{page==="home"&&<HomeFeatureMosaic'), main.indexOf('{page==="explore"&&<DeferredSectionBoundary')), /<HomeDiscovery\b/, "HomeDiscovery must remain off the primary Home timeline");
assert.match(discovery, /onNavigate\("explore"\)/, "Explore navigation must remain interactive");
assert.match(discovery, /onNavigate\("communities"\)/, "Community navigation must remain interactive");
assert.match(discovery, /onNavigate\("questions"\)/, "Q&A navigation must remain interactive");
assert.match(discovery, /onNavigate\("videos"\)/, "Video navigation must remain interactive");
assert.match(discovery, /onNavigate\("marketplace"\)/, "Marketplace navigation must remain interactive");
assert.match(discovery, /onNavigate\("create"\)/, "Composer navigation must remain interactive");

for (const selector of [
  ".home-discovery-studio", ".home-discovery-paths", ".home-discovery-path:first-child",
  ".home-discovery-rhythm", ".home-discovery-grid", ".homepage-mosaic",
  ".destination-tile", ".mobile-nav", ".post-card"
]) assert.ok(design.includes(selector), "Missing shared design treatment: " + selector);

assert.match(design, /@media\(max-width:720px\)/, "Mobile layout must be explicitly covered");
assert.match(design, /@media\(max-width:420px\)/, "Small-screen layout must be explicitly covered");
assert.match(design, /prefers-reduced-motion:reduce/, "Reduced-motion preferences must be respected");
assert.match(design, /data-theme=dark/, "Dark mode must retain contrast and themed surfaces");
assert.match(design, /env\(safe-area-inset-bottom\)/, "Mobile navigation must respect device safe areas");
assert.match(mosaic, /\.destination-grid/, "Existing destination mosaics must remain available");
assert.match(mosaic, /\.story-mosaic/, "Existing story mosaics must remain available");
assert.match(main, /navigatePage\("home"\)/, "Home route must remain connected");
assert.match(main, /navigatePage\("explore"\)/, "Explore route must remain connected");
assert.match(main, /navigatePage\("videos"\)/, "Videos route must remain connected");
assert.match(main, /navigatePage\("notifications"\)/, "Alerts route must remain connected");

console.log("PASS: shared Testagram page mosaic, responsive Home discovery, theme, accessibility and navigation contracts");
