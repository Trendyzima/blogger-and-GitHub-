import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
assert.match(app, /searchSuggestions/, "Search should derive instant suggestions from loaded public topics, creators and posts");
assert.ok(app.includes('role="listbox"'), "Instant search suggestions must expose a listbox to assistive technology");
assert.ok(app.includes('aria-autocomplete="list"'), "Unified Search input must announce list autocomplete");
assert.match(app, /search-scope-tabs/, "Unified Search must expose category filters");
assert.ok(app.includes('data-scope={searchScope}'), "Search result filtering must be reflected in the result surface");
assert.match(app, /searchScopeHasResults/, "Empty states must respect the active search category");

assert.match(app, /data-search-result="page"/, "Page search results must be identifiable and keyboard-operable buttons");
assert.match(app, /window\.location\.hash="#\/pages\?slug="\+encodeURIComponent\(p\.slug\)\+"&tab=overview"/, "Selecting a Page search result must deep-link to that Page");
assert.match(app, /if\(page!=="pages"\)return;const params=new URLSearchParams\(location\.hash\.split\("\?"\)\[1\]\|\|""\);const slug=params\.get\("slug"\)/, "Page deep links must resolve from the route slug");
assert.match(app, /profile\\.is_blocked\\|\\|\\(profile\\.is_private\\&\\&!profile\\.is_following\\)/, "Locally loaded search results must exclude blocked and unauthorized private authors");

const searchStart = worker.indexOf('if(p==="/api/search"&&r.method==="GET"){');
assert.notEqual(searchStart, -1, "Unified search endpoint must exist");
const searchEnd = worker.indexOf("\n }", searchStart);
const search = worker.slice(searchStart, searchEnd > searchStart ? searchEnd : searchStart + 14000);
for (const token of ["privateProfiles", "federatedPosts", "communities", "questions", "answers", "pages", "media", "user_blocks", "privacy='public'"]) {
  assert.ok(search.includes(token), `Unified search must preserve visibility-aware ${token} coverage`);
}
assert.match(search, /p\.status='active'/, "Search must only return active Pages");

console.log("Unified search routing and privacy contract passed.");
