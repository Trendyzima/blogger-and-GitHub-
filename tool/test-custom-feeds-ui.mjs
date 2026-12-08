import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");

assert.match(app, /page==="feeds"&&<section className="directory-panel"/, "Custom feeds must remain on the existing feeds route");
assert.match(app, /fetch\(API_BASE\+"\/api\/custom-feeds"/, "The page must continue loading feeds from the existing Worker API");
assert.match(app, /setCustomFeeds\(v=>\[d\.feed,...v\]\)/, "Successful creation must immediately update the directory");
assert.match(app, /pinnedFeedIds/, "The page must retain pinned timeline management");
assert.match(css, /\.directory-panel:has\(\.pinned-feed-manager\)/, "The custom feeds page must receive its dedicated visual system");
assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, "The desktop form must use a balanced responsive grid");
assert.match(css, /@media\(max-width:760px\)[\s\S]*grid-template-columns:minmax\(0,1fr\)/, "The mobile form must collapse to one column");
assert.match(css, /min-height:52px/, "Form controls must have comfortable touch dimensions");
assert.match(css, /mobile-nav \.mobile-create\{display:none!important\}/, "The duplicate floating create action must be hidden on the feed builder");
console.log("PASS: custom feed route and API preserved; responsive form, touch targets and duplicate action contract verified");
