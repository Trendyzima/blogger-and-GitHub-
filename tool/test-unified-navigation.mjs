import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [routes, app, deepLinks] = await Promise.all([
  readFile(new URL("../src/app-navigation.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/deep-links.ts", import.meta.url), "utf8"),
]);

assert.match(routes, /"federation"/, "Fediverse must be a registered application route");
assert.match(routes, /"news".*"sports"/, "News and Sports must be registered application routes");
assert.match(routes, /page: "news", label: "News"/, "News must be visible in the feature directory");
assert.match(routes, /page: "sports", label: "Sports"/, "Sports must be visible in the feature directory");
assert.match(routes, /export function isAppPage/, "hash routing must use the shared route registry");
const routeBlock = routes.match(/export const APP_ROUTES: readonly AppPage\[\] = \[([\s\S]*?)\];/);
assert.ok(routeBlock, "the complete application route registry must be statically discoverable");
const declaredPages = [...routeBlock[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
assert.ok(declaredPages.length > 0, "the application route registry must not be empty");
assert.equal(new Set(declaredPages).size, declaredPages.length, "the application route registry must not contain duplicate route identifiers");
for (const [registryName, registryPattern] of [
  ["PRIMARY_NAV_ITEMS", /export const PRIMARY_NAV_ITEMS = \[([\s\S]*?)\];/],
  ["MOBILE_NAV_ITEMS", /export const MOBILE_NAV_ITEMS = \[([\s\S]*?)\];/],
  ["APP_NAV_ITEMS", /export const APP_NAV_ITEMS = \[([\s\S]*?)\];/],
  ["RAIL_NAV_ITEMS", /export const RAIL_NAV_ITEMS = \[([\s\S]*?)\];/],
]) {
  const registry = routes.match(registryPattern);
  assert.ok(registry, `${registryName} must be statically discoverable`);
  const targets = [...registry[1].matchAll(/page: "([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(targets).size, targets.length, `${registryName} must not contain duplicate destinations`);
  for (const target of targets) assert.ok(declaredPages.includes(target), `${registryName} target must be registered: ${target}`);
}
for (const route of declaredPages) {
  assert.ok(app.includes(`page===\"${route}\"`) || app.includes(`page!==\"${route}\"`), `registered route must have an explicit render or layout branch: ${route}`);
}
for (const match of routes.matchAll(/\{ page: \"([^\"]+)\"/g)) {
  assert.ok(declaredPages.includes(match[1]), `navigation item must target a registered route: ${match[1]}`);
}
assert.match(routes, /PRIMARY_NAV_ITEMS/, "primary navigation must come from the shared registry");
assert.match(routes, /MOBILE_NAV_ITEMS/, "mobile navigation must come from the shared registry");
assert.match(routes, /APP_NAV_ITEMS/, "all feature navigation must come from one shared registry");
assert.equal((app.match(/APP_NAV_ITEMS[.]map[(]/g) || []).length, 1, "the full feature registry belongs in the complete navigation drawer");
assert.ok(app.includes("RAIL_NAV_ITEMS.map("), "the desktop rail must use a compact workspace registry");
assert.ok(app.includes("rail-more-link"), "the compact rail must keep all destinations reachable from More workspaces");
assert.match(routes, /page: "questions", label: "Ask"/, "the Quora-inspired knowledge hub must be a first-class navigation destination");
assert.ok((routes.match(/page: "questions", label: "Ask"/g) || []).length >= 3, "Ask must be available from the primary, mobile and desktop workspace navigation registries");
assert.match(routes, /page: "events", label: "Events"/, "community events must have a first-class workspace route");
assert.ok(app.includes('page==="events"&&'), "the events workspace must render through a dedicated route");
assert.ok(app.includes("<EventsWorkspace"), "Events route must mount the shared events workspace component");
assert.match(app, /const navigateFeature=/, "shared navigation surfaces must use one route handler");
assert.match(routes, /"moderation".*moderatorOnly: true/, "moderation remains explicitly moderator-only");
// Hash parsing moved into the shared deep-link module; invalid destinations must resolve to Home there.
assert.match(app, /function pageFromHash\(\):AppPage\{return parseTestagramHash\(location\.hash\)\.page;\}/, "the application must use the shared deep-link parser");
assert.match(deepLinks, /VALID_PAGES\.has\(page\)\s*\?\s*page\s*:\s*"home"/, "unknown hash routes must safely fall back to Home");
assert.match(app, /PRIMARY_NAV_ITEMS\.map\(/, "top navigation must render from the shared registry");
assert.match(app, /page==="federation"&&[\s\S]*?<FederationPanel/, "Fediverse settings and sharing must have a first-class page");
assert.match(routes, /page: "federation", label: "Fediverse"/, "Fediverse must be present in the shared feature directory");
assert.match(app, /onClick=\{\(\)=>navigateFeature\(item\.page\)\}/, "the navigation drawer and desktop rail must route through the shared feature handler");
assert.doesNotMatch(app.match(/page==="settings"&&[\s\S]*?(?=\n\s*\{page===|$)/)?.[0] || "", /<FederationPanel/, "Fediverse panel must not be duplicated inside Settings");
console.log("Unified Testagram navigation and first-class Fediverse route checks passed.");

assert.match(routes, /"desk"/, "Social Desk must be a registered route");
assert.match(routes, /page: "desk", label: "Social Desk"/, "Social Desk must appear in the shared feature directory");
assert.match(app, /const SocialDesk=React\.lazy\(\(\)=>import\("\.\/social-desk"\)/, "Social Desk must be lazy-loaded");
assert.match(app, /page==="desk"&&[\s\S]*?<SocialDesk/, "Social Desk must have a first-class route");
assert.match(app, /page!=="desk"/, "Social Desk must not fall through to the ordinary single-column feed renderer");
console.log("Social Desk route and lazy navigation checks passed.");
