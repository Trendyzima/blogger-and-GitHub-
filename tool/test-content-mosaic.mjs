import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const featureMosaic = readFileSync(new URL("../src/home-feature-mosaic.tsx", import.meta.url), "utf8");
const explore = readFileSync(new URL("../src/explore-studio.tsx", import.meta.url), "utf8");
assert.doesNotMatch(source, /page==="home"&&<HomeFeatureMosaic/, "Home must not render a feature catalogue");
assert.match(source, /const ExploreStudio=React\.lazy\(\(\)=>import\("\.\/explore-studio"\)/, "Explore must retain its dedicated lazy-loaded discovery studio");
assert.match(source, /\(page==="explore"\|\|page==="news"\|\|page==="sports"\)&&<DeferredSectionBoundary[\s\S]*?<ExploreStudio/, "Explore, News and Sports must share the lazy discovery studio");
assert.match(source, /page==="home"&&<DeferredSectionBoundary sectionName="Stories">/, "Stories must remain a Home-only, independently recoverable section");
assert.match(featureMosaic, /export function ExploreDestinationDirectory/, "Explore must own the complete destination directory");
assert.match(featureMosaic, /EXPLORER_GROUPS/, "The complete feature directory must remain available inside Explore");
assert.match(explore, /import "\.\/home-feature-mosaic\.css";/, "Explore must load destination directory styles with its lazy route, not the Home shell");
assert.match(featureMosaic, /onNavigate\(feature\.page\)/, "Directory destinations must navigate to canonical app routes");
assert.match(featureMosaic, /feature\.page !== "moderation" \|\| isModerator/, "Moderation must remain role-gated");
console.log("PASS: feed-first Home and progressive-disclosure Explore boundary");
