import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const start = app.indexOf('{page==="settings"&&<section');
const end = app.indexOf('{page==="video-history"&&<section', start);
const settings = app.slice(start, end);
assert.ok(start >= 0 && end > start, "The production Settings route must render");
for (const id of ["settings-muted", "settings-privacy", "settings-notifications", "settings-profile-links", "settings-follow-requests", "settings-creator-analytics", "settings-appearance"]) {
  assert.ok(settings.includes(`id="${id}"`) || settings.includes(`id:"${id}"`), `Settings section target missing: ${id}`);
}
assert.match(settings, /label:"Profile privacy"/, "Profile privacy must be directly discoverable");
assert.match(settings, /label:"Appearance"[\\s\\S]*?action:"scroll"/, "Appearance navigation must open its own section");
assert.match(settings, /role="group" aria-label="Choose appearance theme"/, "Theme choices must be grouped accessibly");
assert.match(settings, /aria-pressed=\\{theme==="light"\\}/, "Light theme must expose its selected state");
assert.match(settings, /aria-pressed=\\{theme==="dark"\\}/, "Dark theme must expose its selected state");
assert.match(app, /localStorage\\.setItem\\("testagram:theme",theme\\)/, "Theme choice must persist locally");
for (const endpoint of ["/api/profile/settings", "/api/mutes", "/api/mutes/keywords", "/api/notifications/preferences", "/api/push/subscriptions"]) {
  assert.ok(app.includes(endpoint), `Existing settings backend integration must be preserved: ${endpoint}`);
}
assert.ok(packageJson.scripts["test:settings-hub"], "A dedicated Settings regression command must be available");
console.log("Testagram Settings hub contract passed.");
