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
assert.ok(settings.includes('label:"Profile privacy"'), "Profile privacy must be directly discoverable");
assert.ok(settings.includes('label:"Appearance"') && settings.includes('detail:"Light and dark display themes",action:"scroll"'), "Appearance navigation must open its own section");
assert.ok(settings.includes('role="group" aria-label="Choose appearance theme"'), "Theme choices must be grouped accessibly");
assert.ok(settings.includes('aria-pressed={theme==="light"}') && settings.includes('aria-pressed={theme==="dark"}'), "Theme choices must expose their selected state");
assert.ok(app.includes('localStorage.setItem("testagram:theme",theme)'), "Theme choice must persist locally");
assert.ok(app.includes("Promise.allSettled([read(\"/api/profile/settings\"),read(\"/api/follow-requests\"),read(\"/api/creator/analytics\")])"), "A failed optional profile request must not block the other settings sections");
assert.ok(app.includes("notificationPreferencesLoading"), "Notification controls must wait for account-scoped preferences to load");
assert.ok(app.includes("cache:\"no-store\""), "Account settings reads must not reuse cached private preferences");
assert.ok(app.includes("if(active)setNotificationPreferencesLoading(false)"), "Stale account responses must not update notification loading state");
assert.ok(app.includes('fetch(API_BASE+"/api/mutes",{credentials:"include",cache:"no-store"})'), "Muted account and keyword preferences must be fetched without cache");
assert.ok(app.includes("if(active){setMutedUsers(Array.isArray(data.users)?data.users:[])"), "A stale mute response must not overwrite another account’s settings");
for (const endpoint of ["/api/profile/settings", "/api/mutes", "/api/mutes/keywords", "/api/notifications/preferences", "/api/push/subscriptions"]) {
  assert.ok(app.includes(endpoint), `Existing settings backend integration must be preserved: ${endpoint}`);
}
assert.ok(packageJson.scripts["test:settings-hub"], "A dedicated Settings regression command must be available");
console.log("Testagram Settings hub contract passed.");
