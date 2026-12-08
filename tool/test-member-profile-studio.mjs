import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const component = readFileSync(new URL("../src/member-pages.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

assert.match(component, /"posts"\|"followers"\|"following"\|"media"\|"about"/);
assert.match(component, /member-share-profile/);
assert.match(component, /navigator\.share/);
assert.match(component, /navigator\.clipboard\?\.writeText/);
assert.match(component, /Search profile posts/);
assert.match(component, /Search profile media/);
assert.match(component, /Filter profile content/);
assert.match(component, /Sort profile content/);
assert.match(component, /Search \"\+tab/);
assert.match(component, /PUBLISHED TOPICS/);
assert.match(component, /member-profile-topic-cloud/);
assert.match(component, /featuredPost/);
assert.match(component, /Read featured story/);
assert.match(component, /member-about-studio/);
assert.match(component, /Clear filters/);
assert.match(css, /member-post-tools/);
assert.match(css, /member-connection-tools/);
assert.match(css, /member-profile-topic-cloud/);
assert.match(css, /member-profile-featured/);
assert.match(css, /@media\(max-width:760px\)/);

console.log("Member profile publication studio, archive controls, topic portfolio, audience search and share checks passed.");
