import assert from "node:assert/strict";
import { filterCustomFeedPosts, matchesCustomFeedRules } from "../src/custom-feed-rules.ts";

const entries = [
  {id:"1",post:{title:"Kenya AI startup launches",labels:["Kenya","Technology"],authorUrl:"https://blueski.top/@a",html:"Building useful tools",image:"https://cdn.example/image.jpg"}},
  {id:"2",post:{title:"Football highlights",labels:["Sports"],authorUrl:"https://blueski.top/@b",video:"https://cdn.example/video.mp4"}},
  {id:"3",post:{title:"A quiet journal entry",labels:["Personal"],authorUrl:"https://blueski.top/@c",html:"Today I learned something"}},
];
assert.equal(matchesCustomFeedRules(entries[0].post,{includeTopics:["technology"]}),true);
assert.equal(matchesCustomFeedRules(entries[1].post,{includeTopics:["technology"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeTopics:["sports"]}),true);
assert.equal(matchesCustomFeedRules(entries[1].post,{excludeTopics:["sports"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{includeKeywords:["AI startup"]}),true);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeKeywords:["launches"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{includeAuthors:["https://blueski.top/@a"]}),true);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeAuthors:["https://blueski.top/@a"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{mediaTypes:["image"]}),true);
assert.equal(matchesCustomFeedRules(entries[1].post,{mediaTypes:["image"]}),false);
assert.equal(matchesCustomFeedRules(entries[2].post,{mediaOnly:true}),false);
assert.deepEqual(filterCustomFeedPosts(entries,{includeTopics:["technology"],mediaTypes:["image"]}).map(x=>x.id),["1"]);
assert.equal(filterCustomFeedPosts(entries,{}).length,3);
console.log("PASS: custom feed topic, keyword, creator and media filters are deterministic and composable");
