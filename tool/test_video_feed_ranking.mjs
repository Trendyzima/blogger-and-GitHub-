import assert from "node:assert/strict";
import { rankVideoFeed, rankVideoTopics, rankDiscoveryTopics } from "../src/video-feed-ranking.ts";
const now = Date.parse("2026-12-11T12:00:00Z");
const ago = h => new Date(now - h * 3600000).toISOString();
const videos = [
 {id:"a1",url:"https://x.test/a1",title:"A followed creator video",labels:["Travel"],published:ago(30),author:"A",authorUrl:"https://x.test/a"},
 {id:"a2",url:"https://x.test/a2",title:"Another creator video",labels:["Travel"],published:ago(2),author:"A",authorUrl:"https://x.test/a"},
 {id:"b1",url:"https://x.test/b1",title:"A different creator video",labels:["Technology"],published:ago(5),author:"B",authorUrl:"https://x.test/b"},
 {id:"c1",url:"https://x.test/c1",title:"Latest public clip",labels:["Technology","Culture"],published:ago(1),author:"C",authorUrl:"https://x.test/c"},
];
const forYou=rankVideoFeed(videos,{mode:"for-you",followedAuthors:["https://x.test/a"],now});
assert.equal(forYou[0].authorUrl,"https://x.test/a","followed creators receive a relevance boost");
assert.ok(forYou.findIndex(v=>v.authorUrl==="https://x.test/b")<4,"creator diversity prevents one page dominating");
const following=rankVideoFeed(videos,{mode:"following",followedAuthors:["https://x.test/b"],now});
assert.deepEqual(following.map(v=>v.id),["b1"],"Following is scoped to followed creators");
const latest=rankVideoFeed(videos,{mode:"latest",now});
assert.equal(latest[0].id,"c1","Latest remains chronological");
assert.deepEqual(rankVideoFeed([],{mode:"for-you",now}),[]);
const topics=rankVideoTopics(videos,now,12);
assert.equal(topics[0],"Technology","topic ordering uses recent coverage and multiple creators");
assert.ok(topics.includes("Travel"));
assert.deepEqual(rankDiscoveryTopics(videos,now,12),topics,"the same creator-diverse topic ranking is reusable across public discovery surfaces");
assert.deepEqual(rankVideoTopics([],now),[]);
console.log("Shared public video ranking and topic ordering tests passed.");
