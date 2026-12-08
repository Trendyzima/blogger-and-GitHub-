import assert from "node:assert/strict";
import { parseFeedTopicAnnotations, sanitizeFeedTopicCandidates } from "../worker/feed-topic-ai.ts";
const candidates=sanitizeFeedTopicCandidates([{id:"p1",title:" AI in Kenya ",labels:["Technology","AI","AI"],excerpt:"Public post text"},{id:"p1",title:"duplicate"},{id:"",title:"missing id"},{id:"p2",title:"x".repeat(240)}]);
assert.equal(candidates.length,2);assert.equal(candidates[0].title,"AI in Kenya");assert.deepEqual(candidates[0].labels,["Technology","AI"]);assert.equal(candidates[1].title.length,180);
const parsed=parseFeedTopicAnnotations(JSON.stringify({items:[{id:"p1",topics:["Artificial Intelligence","Kenya","Artificial Intelligence"]},{id:"other",topics:["Ignore"]},{id:"p2",topics:[""]}]}),["p1","p2"]);
assert.deepEqual(parsed,[{id:"p1",topics:["Artificial Intelligence","Kenya"]}],"only requested IDs and bounded non-empty topics are accepted");
assert.deepEqual(parseFeedTopicAnnotations("not json",["p1"]),[]);
console.log("Gemini feed topic input and output validation tests passed.");
