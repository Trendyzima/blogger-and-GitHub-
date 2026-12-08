import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const main = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

assert.match(main, /isOwnActiveProfile/);
assert.match(main, /Edit profile/);
assert.match(main, /setSelectedProfile\("?"\)/);
assert.match(main, /"mentions"/);
assert.match(main, /page==="mentions"/);
assert.match(main, /n\.kind==="mention"/);
assert.match(main, /notifications\.filter\(n=>n\.kind==="mention"\)/);
assert.match(main, /Trends for you/);
assert.match(main, /x-trend-item/);
assert.match(main, /x-hashtag-grid/);
assert.match(main, /SuggestedPeopleRail apiBase=\{API_BASE\}/);
assert.match(main, /openNotificationTarget\(n\)/);
assert.match(css, /\.x-discovery-heading/);
assert.match(css, /\.x-trend-item/);
assert.match(css, /\.x-mention-row/);
assert.match(css, /\.x-hashtag-grid/);
assert.match(css, /@media\(max-width:640px\)/);

console.log("Profile editing, trends, hashtags, mentions and suggested-people checks passed.");
