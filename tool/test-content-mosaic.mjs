import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/content-mosaic.css", import.meta.url), "utf8");
assert.doesNotMatch(source, /homepage-mosaic/, "Home should prioritize the live social timeline instead of a landing-page mosaic");
assert.ok(source.includes('page==="explore"&&<section className="discover-mosaic"'), "Explore must own the discovery destinations and editorial mosaic");
assert.match(source, /discover-mosaic/, "Explore must render its own discovery surface");
assert.ok(source.includes('className="explore-destinations"') && source.includes('navigatePage("videos")'), "Video discovery must open its own page");
assert.ok(source.includes('navigatePage("communities")'), "Communities must have a dedicated destination");
assert.match(source, /explore-story-mosaic/, "Explore must have a visual media mosaic");
assert.match(source, /page!=="video-history"&&page!=="explore"/, "Explore must not fall back to the generic home timeline");
assert.match(source, /Open inside Testagram/, "Blogger post previews must open internally");
assert.doesNotMatch(source, /href=\{BLOG_HOME/, "The interface must not expose Blogger as a user-facing navigation destination");
assert.match(css, /@media\(max-width:720px\)/, "Mosaic must have a mobile layout");
assert.match(css, /@media\(max-width:360px\)/, "Mosaic must handle narrow Android screens");
console.log("PASS: social-first Home, dedicated Explore mosaic, internal Blogger routing and responsive layouts");
