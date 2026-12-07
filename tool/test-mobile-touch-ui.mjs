import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/x-social-experience.css", import.meta.url), "utf8");
const required = [
  ".post-card .post-actions",
  "grid-template-columns:repeat(4,minmax(0,1fr))",
  "min-height:48px",
  ".testagram-poll .poll-option",
  "min-height:58px",
  ".testagram-poll .poll-vote-button",
  "min-height:54px",
  ".mobile-nav>button:not(.mobile-create)",
  "env(safe-area-inset-bottom)",
  "prefers-reduced-motion:reduce"
];
for (const token of required) assert.ok(css.includes(token), `Missing mobile usability rule: ${token}`);
const actionRule = css.match(/\.app-shell \.post-card \.post-actions button\s*\{([^}]+)\}/);
assert.ok(actionRule, "Post action button rule must exist");
assert.match(actionRule[1], /min-height:\s*46px/);
assert.match(actionRule[1], /font-size:\s*12px/);
console.log("Mobile touch UI regression checks passed.");
