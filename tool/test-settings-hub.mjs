import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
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
assert.ok(app.includes("notificationPreferencesOwnerId===accountUser?.id&&notificationPreferences[key]"), "A new account must never briefly see another account’s notification choices");
assert.ok(app.includes("profileSettingsOwnerId===accountUser?.id&&profilePrivate"), "A new account must never briefly see another account’s profile privacy state");
assert.ok(app.includes("mutedPreferencesOwnerId===accountUser?.id?mutedUsers:[]"), "Muted account lists must be scoped to the active account");
assert.ok(app.includes("mutedPreferencesOwnerId===accountUser?.id?mutedKeywords:[]"), "Muted keyword lists must be scoped to the active account");
assert.ok(app.includes("cache:\"no-store\""), "Account settings reads must not reuse cached private preferences");
assert.ok(app.includes("if(active)setNotificationPreferencesLoading(false)"), "Stale account responses must not update notification loading state");
assert.ok(app.includes('fetch(API_BASE+"/api/mutes",{credentials:"include",cache:"no-store"})'), "Muted account and keyword preferences must be fetched without cache");
assert.ok(app.includes("if(active){setMutedUsers(Array.isArray(data.users)?data.users:[])"), "A stale mute response must not overwrite another account’s settings");
for (const endpoint of ["/api/profile/settings", "/api/mutes", "/api/mutes/keywords", "/api/notifications/preferences", "/api/push/subscriptions"]) {
  assert.ok(app.includes(endpoint), `Existing settings backend integration must be preserved: ${endpoint}`);
}
const profileRoute = worker.slice(worker.indexOf('if(p==="/api/profile/settings"&&r.method==="GET")'), worker.indexOf('if(p==="/api/follow-requests"&&r.method==="GET")'));
assert.ok(profileRoute.includes('const me=await current(r,e)'), "Profile settings reads and writes must require the authenticated member");
assert.ok(profileRoute.includes('WHERE post_key=? AND owner_id=?'), "Only a member’s own Blogger post may be pinned");
assert.ok(profileRoute.includes('invalidateBloggerPublicPostsCache(r,ctx)'), "Profile privacy changes must invalidate the public Blogger feed cache");

const muteRoute = worker.slice(worker.indexOf('if(p==="/api/mutes"&&r.method==="GET")'), worker.indexOf('if(p==="/api/polls"&&r.method==="GET")'));
assert.ok(muteRoute.includes('mu.user_id=?'), "Muted accounts must be isolated by owner");
assert.ok(muteRoute.includes('muted_keywords WHERE user_id=?'), "Muted keywords must be isolated by owner");
assert.ok(muteRoute.includes('(SELECT COUNT(*) FROM muted_keywords WHERE user_id=?)<100'), "Keyword filters must enforce the 100-item server limit atomically");
assert.ok(muteRoute.includes('You can mute up to 100 keywords.'), "Keyword capacity failures must be explicit");

const pushDeleteRoute = worker.slice(worker.indexOf('if(p==="/api/push/subscriptions"&&r.method==="DELETE")'), worker.indexOf('if(p==="/api/comments"&&r.method==="DELETE")'));
assert.ok(pushDeleteRoute.includes('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?'), "A member may remove only their own device subscription");

const notificationRoute = worker.slice(worker.indexOf('if(p==="/api/notifications/preferences"'), worker.indexOf('async function mpesaToken'));
assert.ok(notificationRoute.includes('const me=await current(r,e)'), "Notification preferences must require authentication");
assert.ok(notificationRoute.includes('ON CONFLICT(user_id) DO UPDATE'), "Notification preferences must persist per member");
assert.ok(packageJson.scripts["test:settings-hub"], "A dedicated Settings regression command must be available");
console.log("Testagram Settings hub contract passed.");
