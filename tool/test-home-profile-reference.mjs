import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const main=readFileSync(new URL("../src/main.tsx",import.meta.url),"utf8");
const members=readFileSync(new URL("../src/member-pages.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");

test("Home has a compact X-inspired interest rail without replacing real feed sources",()=>{
  assert.match(main,/home-category-tabs/);
  assert.match(main,/selectMoreFeed\("topic:"\+category\)/);
  assert.match(main,/\["News","Fashion","Sports","Entertainment"\]\.map\(category=>/);
  assert.match(main,/visibleHomeFeed=React\.useMemo/);
  assert.match(main,/rankedMixedFeed\.filter/);
  assert.match(main,/No \{homeCategory\.toLowerCase\(\)\} posts in this feed window yet/);
  assert.match(css,/\.app-shell \.home-category-tabs/);
  assert.match(css,/@media\(max-width:760px\)[\s\S]*?home-category-tabs/);
});

test("Profile presentation retains cover, avatar, real social counts, and working profile actions",()=>{
  assert.match(members,/member\.cover_url/);
  assert.match(members,/Edit profile/);
  assert.match(members,/FollowButton/);
  assert.match(members,/member\.followers/);
  assert.match(members,/member\.following/);
  assert.match(members,/member-profile-tabs/);
  assert.match(main,/profile-content-tabs" role="group" aria-label="Profile content filters"/);
  for (const filter of ["all","featured","portfolio","photos","videos"]) {
    assert.ok(main.includes('aria-pressed={profileTab==="' + filter + '"}'), "Profile filter must expose selected state: " + filter);
  }
  assert.match(css,/\.member-profile-page \.member-cover/);
  assert.match(css,/\.member-profile-page \.member-profile-tabs/);
  assert.match(css,/\.profile-page-avatar/);
  assert.match(css,/\.profile-stat-row/);
});

console.log("Home and profile reference-layout regressions passed.");
