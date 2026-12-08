import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const switchers = source.match(/className="feed-tabs"/g) || [];
assert.equal(switchers.length, 1, "The feed must render exactly one feed-tab switcher");
assert.doesNotMatch(source, /className="feed-controls"/, "The legacy duplicate feed-controls row must stay removed");
assert.match(source, /page!=="post"&&<>[\s\S]*className="feed-toolbar"/, "The feed toolbar must be hidden on post-detail pages");
assert.match(source, /page!=="post"&&<>[\s\S]*className="topic-chips"/, "Topic chips must be hidden on post-detail pages");
console.log("PASS: single feed switcher; post details have no duplicate feed navigation");
