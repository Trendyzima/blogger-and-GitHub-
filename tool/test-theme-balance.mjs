import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/theme-balance.css", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

assert.match(app, /import "\.\/theme-balance\.css";/, "Balanced theme must be imported by the production app");
const cssImports = [...app.matchAll(/import "\.\/[^"]+\.css";/g)].map(match => match[0]);
assert.equal(cssImports.at(-3), 'import "./theme-balance.css";', "Balanced shared theme must precede page-specific composition layers");
assert.equal(cssImports.at(-2), 'import "./home-feed-experience.css";', "Dedicated Home composition must follow the shared balanced theme");
assert.equal(cssImports.at(-1), 'import "./social-screen-system.css";', "The unified social-screen composition must be the final page-specific cascade layer");
assert.match(theme, /--tg-bg:#f4f7fb/, "Light mode must use the calm neutral canvas");
assert.match(theme, /--tg-surface:#fff/, "Light mode must use clean white surfaces");
assert.match(theme, /--tg-accent:#1769aa/, "Light mode must retain a clear Testagram blue accent");
assert.match(theme, /\.app-shell\[data-theme="dark"\]/, "Dark mode must have a complete token set");
for (const token of ["--tg-bg:#0e1726","--tg-surface:#142033","--tg-text:#edf3fc","--tg-muted:#a9b8cc","--tg-line:#2b3c54","--tg-accent:#91caff"]) {
  assert.ok(theme.includes(token), `Dark theme token missing: ${token}`);
}
for (const selector of [".post-card",".composer",".side-panel",".community-card",".question-card",".answer-card",".market-product",".notification-row",".media-asset-card",".modal-panel",".mobile-nav"]) {
  assert.ok(theme.includes(selector), `Shared visual surface not covered: ${selector}`);
}
assert.match(theme, /prefers-reduced-motion:reduce/, "Theme motion must respect reduced-motion preferences");
assert.match(theme, /:focus-visible/, "Interactive elements must retain visible keyboard focus");
assert.match(theme, /@media\(max-width:760px\)/, "Mobile shell must be included in the shared visual layer");
assert.ok(packageJson.scripts["test:theme-balance"], "A dedicated balanced-theme regression command must be available");
console.log("Testagram balanced theme contract passed.");
