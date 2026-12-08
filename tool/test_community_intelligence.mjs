import assert from "node:assert/strict";
import { rankCommunityPulse } from "../src/community-intelligence.ts";
const now=Date.parse("2026-12-09T12:00:00.000Z");
const at=hours=>new Date(now-hours*3600000).toISOString();
const items=[
 {id:"fast-discussion",title:"A useful discussion",published:at(2),recentReplies:8,uniqueParticipants:6},
 {id:"viral-no-discussion",title:"Popular but quiet",published:at(1),recentReplies:0,uniqueParticipants:1},
 {id:"stale-discussion",title:"Old discussion",published:at(100),recentReplies:100,uniqueParticipants:40},
 {id:"small-conversation",title:"A few voices",published:at(5),recentReplies:2,uniqueParticipants:3},
];
const pulse=rankCommunityPulse(items,now,4);
assert.deepEqual(pulse.map(x=>x.id),["fast-discussion","small-conversation"],"pulse prioritizes fresh multi-voice discussion and excludes stale or one-person popularity");
assert.equal(rankCommunityPulse(items,now,1).length,1,"pulse limit is bounded");
assert.deepEqual(rankCommunityPulse([],now),[],"empty inventory is safe");
console.log("Community pulse ranking regressions passed.");
