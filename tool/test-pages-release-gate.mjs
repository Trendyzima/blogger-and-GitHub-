import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
const required = workflow.slice(workflow.indexOf("required_workflows=("), workflow.indexOf(")", workflow.indexOf("required_workflows=(")) + 1);
assert.match(required, /"Testagram CI"/);
assert.match(required, /"Testagram Automation Tests"/);
assert.match(required, /"Testagram distributed service network"/);
assert.doesNotMatch(required, /"Deploy Testagram API"/,
  "The separately approved manual Worker deployment must not be a same-commit push prerequisite.");
assert.match(workflow, /https:\/\/api\.blueski\.top\/health/,
  "Pages release must still require a live Worker health response.");
assert.match(workflow, /\/api\/public\/posts\?maxResults=1&startIndex=1/,
  "Pages release must still require the public Blogger feed contract.");
assert.match(workflow, /shared creator-owned public feed is not ready/,
  "A missing public feed contract must continue to block Pages release.");
console.log("PASS: Pages waits for same-SHA automated quality gates and live Worker/feed probes, not a manual Worker deployment workflow.");
