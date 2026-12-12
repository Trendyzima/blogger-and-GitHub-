import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/home-feature-mosaic.css", import.meta.url), "utf8");
const featureMosaic = readFileSync(new URL("../src/home-feature-mosaic.tsx", import.meta.url), "utf8");
assert.match(source, /page==="home"&&<HomeFeatureMosaic/, "Home should expose the organized destination mosaic without replacing the live social timeline");
assert.match(source, /page==="explore"&&<ExploreStudio/, "Explore must retain its dedicated discovery studio");
assert.match(featureMosaic, /GROUPS: FeatureGroup\[\]/, "Home destinations should be organized into named groups");
assert.match(featureMosaic, /onNavigate\(feature\.page\)/, "Mosaic destinations must navigate to their canonical app route");
assert.match(featureMosaic, /feature\.page !== "moderation" \|\| isModerator/, "Moderation must remain role-gated");
assert.match(css, /@media\(max-width:760px\)/, "Home mosaic must have a responsive mobile layout");
assert.match(css, /prefers-reduced-motion/, "Home mosaic must respect reduced-motion preferences");
console.log("PASS: organized Home feature mosaic, dedicated Explore studio, role-gated moderation and responsive layout");
