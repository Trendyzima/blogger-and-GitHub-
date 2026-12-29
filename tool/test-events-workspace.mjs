import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [workspace, main, eventFeature] = await Promise.all([
  readFile(new URL("../src/events-workspace.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/community-events.tsx", import.meta.url), "utf8"),
]);

assert.match(workspace, /communities\.filter\(community => community\.privacy !== "private" \|\| community\.is_member === 1\)/, "private community events must only appear for members");
assert.match(workspace, /<CommunityEvents/, "the workspace must reuse the existing community event capability instead of duplicating its APIs");
assert.match(workspace, /aria-pressed=\{community\.id === selectedCommunityId\}/, "community selection must expose accessible selected state");
assert.match(workspace, /aria-label="Available communities"/, "community picker must have an accessible group label");
assert.doesNotMatch(workspace, /role="listitem"/, "community buttons must retain native button semantics");
assert.match(workspace, /onBrowseCommunities/, "the no-community state must provide a route back to community discovery");
assert.match(eventFeature, /\/api\/communities\/events\/rsvp/, "RSVP actions must use the existing authenticated event API");
assert.match(eventFeature, /\/api\/communities\/events/, "event loading and creation must use the existing community event API");
assert.match(main, /page==="events"&&[\s\S]*?<EventsWorkspace/, "the dedicated Events route must render the workspace");
console.log("Community Events workspace route and authorization-boundary checks passed.");
