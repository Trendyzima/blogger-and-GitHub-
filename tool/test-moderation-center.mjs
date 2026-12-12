import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = read("src/main.tsx");
const component = read("src/moderation-center.tsx");
const css = read("src/moderation-center.css");
const packageJson = JSON.parse(read("package.json"));
const workflow = read(".github/workflows/testagram-ci.yml");

assert.ok(app.includes('React.lazy(()=>import("./moderation-center")'), "Moderation must be lazy-loaded as its own route");
assert.ok(app.includes('page==="moderation"&&<ModerationCenter'), "The registered moderation route must render a dedicated moderation screen");
assert.ok(app.includes('page!=="moderation"'), "The moderation route must not also render the generic feed");
assert.ok(app.includes('isModerator={!!accountUser?.isModerator}'), "The moderation UI must receive the authenticated moderator capability");
assert.ok(component.includes("/api/moderation/reports"), "The report queue must use the protected report endpoint");
assert.ok(component.includes("/api/moderation/sellers"), "Seller verification must use the protected seller queue");
assert.ok(component.includes("/api/moderation/sellers/review"), "Seller decisions must use the protected review endpoint");
assert.ok(component.includes('credentials: "include"') && component.includes('cache: "no-store"'), "Moderator data must use authenticated, uncached requests");
assert.ok(component.includes('reviewReport(report, "reviewed")') && component.includes('reviewReport(report, "resolved")') && component.includes('reviewReport(report, "dismissed")'), "All supported report review states must be available");
assert.ok(component.includes('reviewSeller(seller, "approved")') && component.includes('reviewSeller(seller, "rejected")'), "Seller review must support approve and reject decisions");
assert.ok(component.includes("!isModerator"), "Non-moderators must receive an explicit restricted state");
assert.ok(component.includes("Content visibility changes are applied only to target types supported"), "The moderation UI must disclose the limits of report resolution");
assert.ok(css.includes(".moderation-center") && css.includes("@media(max-width:560px)"), "Moderation layout must have responsive styling");
assert.ok(app.includes('className="feed-infinite-end"'), "Exhausted feeds must expose a clear end state");
assert.ok(packageJson.scripts["test:moderation-center"], "A dedicated moderation route regression command must exist");
assert.ok(workflow.includes("npm run test:moderation-center"), "The moderation route regression must run in CI");
console.log("Testagram moderation route, moderator queues and infinite-feed completion checks passed.");
