import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8");

const forbiddenPolling = [
  'window.setInterval(syncVisibleMixWindow,300000)',
  'window.setInterval(()=>void refreshVideoInventory(),60000)',
  'window.setInterval(()=>{if(document.visibilityState==="visible")void load()},300000)',
  'window.setInterval(()=>void refreshPagePosts(),300000)',
  'window.setInterval(()=>void refreshPages(),300000)',
  'window.setInterval(()=>{if(document.visibilityState==="visible")void refreshNotifications()},300000)',
  'window.setInterval(()=>void refresh(),120000)',
  'window.setInterval(()=>void refreshFromServer(),300000)',
  'window.setInterval(()=>void refreshAccountBlogs(),15*60*1000)'
];
for (const pattern of forbiddenPolling) {
  assert.equal(main.includes(pattern), false, `Background polling must be event-driven, found: ${pattern}`);
}

assert.ok(main.includes('Math.floor(Date.now()/600000)'), "feed remix window must be ten minutes");
assert.ok(main.includes('window.addEventListener("focus",syncVisibleMixWindow)'), "feed remix must refresh on focus");
assert.ok(main.includes('document.addEventListener("visibilitychange",syncVisibleMixWindow)'), "feed remix must refresh on visibility restoration");
assert.ok(main.includes('delayMs=changed?15000:Math.min(delayMs*2,300000)'), "Blogger revision refresh must use bounded exponential backoff");
assert.ok(main.includes('window.setInterval(()=>void reconcile(),60000)'), "pending Blogger media status may use a bounded one-minute check");
assert.ok(main.includes('messageRecipient?15000:300000'), "only an open message thread may use fast polling; idle inbox backs off to five minutes");
assert.ok(main.includes('window.addEventListener("focus",onVisible)'), "notifications and interactive surfaces must refresh on focus");
console.log("PASS: idle feed, Page, notification, engagement and profile views do not continuously poll; only bounded pending-media, Blogger-recovery and active-chat checks remain.");
