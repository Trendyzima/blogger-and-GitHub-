import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filterCustomFeedPosts, matchesCustomFeedRules } from "../src/custom-feed-rules.ts";

const entries = [
  {id:"1",post:{title:"Kenya AI startup launches",labels:["Kenya","Technology"],authorUrl:"https://blueski.top/@a",html:"Building useful tools",image:"https://cdn.example/image.jpg"}},
  {id:"2",post:{title:"Football highlights",labels:["Sports"],authorUrl:"https://blueski.top/@b",video:"https://cdn.example/video.mp4"}},
  {id:"3",post:{title:"A quiet journal entry",labels:["Personal"],authorUrl:"https://blueski.top/@c",html:"Today I learned something"}},
];
assert.equal(matchesCustomFeedRules(entries[0].post,{includeTopics:["technology"]}),true);
const localTitleTopic={title:"Technology for small farms",labels:["Agriculture"],authorUrl:"https://blueski.top/@farmer",html:"A practical field report",image:"https://cdn.example/farm.jpg"};
assert.equal(matchesCustomFeedRules(localTitleTopic,{includeTopics:["technology"]}),true,"topic rules should match normalized post text, not labels alone");
assert.equal(matchesCustomFeedRules(localTitleTopic,{mediaTypes:["image"]}),true,"image media type should be evaluated by the shared post classifier");
assert.equal(matchesCustomFeedRules(entries[1].post,{includeTopics:["technology"]}),false);
assert.equal(matchesCustomFeedRules({title:"A party for everyone",labels:[]},{includeTopics:["art"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeTopics:["sports"]}),true);
assert.equal(matchesCustomFeedRules(entries[1].post,{excludeTopics:["sports"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{includeKeywords:["AI startup"]}),true);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeKeywords:["launches"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{includeAuthors:["https://blueski.top/@a"]}),true);
assert.equal(matchesCustomFeedRules(entries[0].post,{excludeAuthors:["https://blueski.top/@a"]}),false);
assert.equal(matchesCustomFeedRules(entries[0].post,{mediaTypes:["image"]}),true);
assert.equal(matchesCustomFeedRules(entries[1].post,{mediaTypes:["image"]}),false);
assert.equal(matchesCustomFeedRules(entries[2].post,{mediaOnly:true}),false);
const federatedVideo={title:"Federated football clip",labels:["Sports"],actorUrl:"https://social.example/@creator",attachments:[{type:"Video",mediaType:"video/mp4"}]};
const federatedImage={title:"Federated photo essay",labels:["Culture"],actorUrl:"https://social.example/@artist",attachments:[{type:"Image",mediaType:"image/jpeg"}]};
assert.equal(matchesCustomFeedRules(federatedVideo,{mediaOnly:true}),true);
assert.equal(matchesCustomFeedRules(federatedVideo,{mediaTypes:["video"]}),true);
assert.equal(matchesCustomFeedRules(federatedVideo,{mediaTypes:["image"]}),false);
assert.equal(matchesCustomFeedRules(federatedImage,{mediaTypes:["image"]}),true);
assert.equal(matchesCustomFeedRules(federatedVideo,{excludeTopics:["sports"]}),false);
assert.deepEqual(filterCustomFeedPosts(entries,{includeTopics:["technology"],mediaTypes:["image"]}).map(x=>x.id),["1"]);
assert.equal(filterCustomFeedPosts(entries,{}).length,3);
const app = readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker/index.ts", import.meta.url), "utf8");
assert.match(app, /filterCustomFeedPosts\(mixedFeed,activeCustomFeed\.rules/);
const filteredBaseBlock=app.slice(app.indexOf("const filteredBase="),app.indexOf("const filtered="));
assert.ok(filteredBaseBlock.length>0,"base feed selector should exist");
assert.doesNotMatch(filteredBaseBlock,/activeCustomFeed/,"custom feed rules must not pre-filter local posts before the shared mixed-feed evaluator");
assert.match(app,/if\(activeCustomFeed\?\.sort==="engagement"\)/,"engagement custom feeds should use an explicit mixed-source ordering");
assert.match(app,/entry\.source==="federation"\?Math\.max\(0,Number\(entry\.post\.likes\|\|0\)\)/,"federated engagement should use provider-supplied interaction counts");
assert.match(app,/reactionState\[entry\.post\.url\]/,"local engagement should use loaded reaction counts");
const federatedEligibility=app.slice(app.indexOf("const federatedFeedBase="),app.indexOf("const shouldMixCommunityFeed="));
assert.ok(federatedEligibility.length>0,"federated eligibility stage should exist");
const federatedEligibilityCode=federatedEligibility.replace(/\/\/.*$/gm,"");
assert.doesNotMatch(federatedEligibilityCode,/mediaOnly|mediaTypes|includeTopics|excludeTopics|includeKeywords|excludeKeywords/,"federated entries must reach the shared custom-rule evaluator without a divergent pre-filter");
assert.match(app, /excludeTopics:split\(feedExcludeTopics\)/);
assert.match(app, /mediaTypes:feedMediaTypes/);
assert.match(app, /feed-format-options/);
assert.match(worker, /excludeTopics:cleanList\(raw\.excludeTopics,12\)/);
assert.match(worker, /mediaTypes:Array\.isArray\(raw\.mediaTypes\)/);
console.log("PASS: advanced feed rules are applied in the unified timeline, exposed in the responsive builder and validated by the Worker");
