import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/theme-balance.css", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

assert.match(app, /import "\.\/theme-balance\.css";/, "Balanced theme must be imported by the production app");
const cssImports = [...app.matchAll(/import "\.\/[^"]+\.css";/g)].map(match => match[0]);
assert.equal(cssImports.at(-1), 'import "./theme-balance.css";', "Balanced theme must be the final CSS cascade layer");

// Assert the effective Blueski token blocks, not merely stale values that may
// remain earlier in the cascade and be overridden later.
assert.match(theme, /\.app-shell\{[^}]*--tg-bg:#f3f6fb;[^}]*--tg-surface:#fff;[^}]*--tg-text:#14243b;[^}]*--tg-muted:#687b94;[^}]*--tg-line:#e3eaf3;[^}]*--tg-accent:#176fb5;[^}]*\}/s,
  "The final light theme must use the canonical Blueski web tokens");
assert.match(theme, /\.app-shell\[data-theme="dark"\]\{[^}]*--tg-bg:#0b1422;[^}]*--tg-surface:#121f31;[^}]*--tg-surface-2:#192a40;[^}]*--tg-text:#edf4ff;[^}]*--tg-muted:#a8b9cf;[^}]*--tg-line:#2a3d56;[^}]*--tg-accent:#75bfff;[^}]*\}/s,
  "The final dark theme must use the canonical Blueski web tokens");

for (const selector of [
  ".post-card", ".composer", ".side-panel", ".community-card", ".question-card",
  ".answer-card", ".market-product", ".notification-row", ".media-asset-card",
  ".modal-panel", ".mobile-nav", ".profile-studio-card", ".profile-gallery-panel",
  ".page-experience", ".short-video-card", ".video-player-fallback",
  ".explore-studio", ".trending-discovery", ".hashtag-studio", ".dm-inbox",
  ".dm-conversation", ".notification-center", ".marketplace", ".monetization-page",
  ".settings-hub", ".feed-settings-panel", ".federated-post-card",
  ".community-thread-panel", ".stories-panel", ".video-history-panel",
  ".compose-media-picker", ".thread-media-picker", ".question-discovery-toolbar"
]) {
  assert.ok(theme.includes(selector), `Shared visual surface not covered: ${selector}`);
}
for (const token of ["--blueski-ease", "--blueski-ring", "--tg-radius-card:20px", "--tg-radius-control:13px"]) {
  assert.ok(theme.includes(token), `Shared design token missing: ${token}`);
}
assert.match(theme, /prefers-reduced-motion:reduce/, "Theme motion must respect reduced-motion preferences");
assert.match(theme, /:focus-visible/, "Interactive elements must retain visible keyboard focus");
assert.match(theme, /@media\(max-width:760px\)/, "Mobile shell must be included in the shared visual layer");
assert.match(theme, /@media\(min-width:761px\) and \(max-width:1120px\)/, "Tablet layout must have a deliberate responsive composition");
assert.match(theme, /@media\(max-width:560px\)/, "Compact phone layout must be explicitly supported");
assert.match(theme, /button:disabled/, "Disabled control states must remain legible");
assert.ok(packageJson.scripts["test:theme-balance"], "A dedicated balanced-theme regression command must be available");

console.log("Blueski cross-surface theme contract passed.");
