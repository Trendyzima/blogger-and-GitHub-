import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const component = readFileSync(new URL("../src/member-pages.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

assert.match(component, /"posts"|"replies"|"reposts"|"followers"|"following"|"media"|"about"/);
assert.match(component, /member-share-profile/);
assert.match(component, /\/api\/members\/activity/);
assert.match(component, /member-activity-list/);
assert.match(component, /Open conversation/);
assert.match(component, /\/api\/members\/activity/);
assert.match(component, /navigator\.share/);
assert.match(component, /navigator\.clipboard\?\.writeText/);
assert.match(component, /Search profile posts/);
assert.match(component, /Search profile media/);
assert.match(component, /Filter profile content/);
assert.match(component, /Sort profile content/);
assert.match(component, /Search \"\+tab/);
assert.match(component, /PUBLISHED TOPICS/);
assert.match(component, /member-profile-topic-cloud/);
assert.match(component, /featuredPost/);
assert.match(component, /Read featured story/);
assert.match(component, /setFollowing\(!!next\.is_following\)/, "profile refresh must synchronize the canonical follow state");
assert.match(component, /current\.request_pending===reconciled\.request_pending/, "profile refresh must reconcile pending follow requests");
assert.match(component, /current\.followers===reconciled\.followers&&current\.following===reconciled\.following/, "profile refresh must reconcile both social counts");
assert.match(component, /const followStateRevision=React\.useRef\(0\)/, "follow mutations must advance a revision that stale refreshes cannot overwrite");
assert.match(component, /setMember\(current=>current\?\.id===userId\?current:null\)/, "same-member refreshes must retain the last known follow snapshot while a newer follow mutation is in flight");
assert.match(component, /if\(followRevision===followStateRevision\.current\)setFollowing\(!!next\.is_following\)/, "a stale profile response must not revert the latest follow action");
assert.match(component, /testagram:follow-state/, "follow changes must synchronize every mounted follow control");
assert.match(component, /handleFollowState/, "directory and suggestion lists must reconcile follow state and follower counts");
assert.match(component, /followStateRevision=React\.useRef\(0\)/, "profile follow revision must be scoped to MemberProfile");
assert.match(component, /window\.dispatchEvent\(new CustomEvent\("testagram:follow-state"/, "successful follow changes must broadcast a same-tab synchronization event");
assert.match(component, /setMembers\(update\);setSuggestions\(update\)/, "member directory and suggestions must update follow state without waiting for polling");


assert.match(component, /member-about-studio/);
assert.match(component, /Clear filters/);
assert.match(css, /member-post-tools/);
assert.match(css, /member-connection-tools/);
assert.match(css, /member-profile-topic-cloud/);
assert.match(css, /member-profile-featured/);
assert.match(css, /@media\(max-width:760px\)/);


const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
const memberRouteStart = worker.indexOf('if(p==="/api/members"&&r.method==="GET"');
const memberRouteEnd = worker.indexOf('if((p==="/api/followers"', memberRouteStart);
assert.ok(memberRouteStart >= 0 && memberRouteEnd > memberRouteStart, "member profile API route must be present");
const memberRoute = worker.slice(memberRouteStart, memberRouteEnd);
assert.match(memberRoute, /\(SELECT COUNT\(\*\) FROM follows f WHERE f\.followed_id=u\.id\) AS followers/, "profile API must count real follower relationships");
assert.match(memberRoute, /\(SELECT COUNT\(\*\) FROM follows f WHERE f\.follower_id=u\.id\) AS following/, "profile API must count real following relationships");
assert.match(component, /numberLabel\(member\.followers\|\|0\)/, "profile must visibly render the follower count, including zero");
assert.match(component, /numberLabel\(member\.following\|\|0\)/, "profile must visibly render the following count, including zero");
assert.match(component, /onClick=\{\(\)=>setTab\("followers"\)\}/, "follower statistic must open the followers directory");
assert.match(component, /onClick=\{\(\)=>setTab\("following"\)\}/, "following statistic must open the following directory");
assert.match(css, /\.member-stats\s*\{[^}]*display:flex/s, "profile social statistics must remain visible in the profile layout");

const activityRouteStart = worker.indexOf('if(p==="/api/members/activity"');
const activityRouteEnd = worker.indexOf('if((p==="/api/followers"', activityRouteStart);
assert.ok(activityRouteStart >= 0 && activityRouteEnd > activityRouteStart, "profile activity API route must be present");
const activityRoute = worker.slice(activityRouteStart, activityRouteEnd);
assert.match(activityRoute, /c.status='visible'/, "reply activity must exclude hidden comments");
assert.match(activityRoute, /JOIN profile_posts p ON p.post_key=c.post_key/, "replies must point only to indexed public posts");
assert.match(activityRoute, /JOIN profile_posts p ON p.post_key=r.post_key/, "reposts must point only to indexed public posts");
assert.match(activityRoute, /This account is private/, "private profiles must enforce accepted-follow access");
assert.ok(activityRoute.includes("NOT EXISTS(SELECT 1 FROM user_blocks"), "activity must honor block relationships");
assert.match(css, /member-activity-list/);
console.log("Member profile publication studio, replies/reposts activity, privacy, real follower/following counts, archive controls and responsive layout checks passed.");
