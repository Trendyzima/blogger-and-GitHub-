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
  "prefers-reduced-motion:reduce",
  "TESTAGRAM 2026 — modern product UI direction",
  "backdrop-filter:blur(22px)",
  "linear-gradient(135deg,#5274f5,#7257df)",
  "border-radius:22px",
  "grid-template-columns:230px minmax(0,680px) 290px",
  ".app-shell .mobile-nav>button:not(.mobile-create){flex:1 1 0;min-width:0}",
  ".app-shell .topnav button{min-width:70px;padding:0 8px}"
];
for (const token of required) assert.ok(css.includes(token), `Missing mobile usability rule: ${token}`);
const actionRules = [...css.matchAll(/\.app-shell \.post-card \.post-actions button\s*\{([^}]+)\}/g)];
assert.ok(actionRules.length >= 2, "Base and touch-upgraded post action rules must exist");
const desktopActionRule = actionRules.find(rule => /min-height:\s*46px/.test(rule[1]) && /font-size:\s*12px/.test(rule[1]));
const mobileActionRule = actionRules.find(rule => /min-height:\s*48px/.test(rule[1]) && /font-size:\s*11px/.test(rule[1]));
assert.ok(desktopActionRule, "Desktop actions must retain a readable 46px minimum target");
assert.ok(mobileActionRule, "Mobile actions must use a 48px touch target");
console.log("Mobile touch UI regression checks passed.");
