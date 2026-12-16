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
const followedChronology = rankVideoFeed([
 {id:"followed-old",url:"https://x.test/old",title:"Older followed creator",labels:["Technology"],published:ago(48),author:"A",authorUrl:"https://x.test/a"},
 {id:"followed-new",url:"https://x.test/new",title:"Newer followed creator",labels:["Travel"],published:ago(1),author:"B",authorUrl:"https://x.test/b"},
 {id:"not-followed-newest",url:"https://x.test/not-followed",title:"Newest unrelated creator",labels:["Culture"],published:ago(0.1),author:"C",authorUrl:"https://x.test/c"}
],{mode:"following",followedAuthors:["https://x.test/a","https://x.test/b"],now});
assert.deepEqual(followedChronology.map(video=>video.id),["followed-new","followed-old"],"Following is newest-first across followed creators and excludes everyone else");
const latest=rankVideoFeed(videos,{mode:"latest",now});
assert.equal(latest[0].id,"c1","Latest remains chronological");
assert.deepEqual(rankVideoFeed([],{mode:"for-you",now}),[]);
const topics=rankVideoTopics(videos,now,12);
assert.equal(topics[0],"Technology","topic ordering uses recent coverage and multiple creators");
assert.ok(topics.includes("Travel"));
assert.deepEqual(rankDiscoveryTopics(videos,now,12),topics,"the same creator-diverse topic ranking is reusable across public discovery surfaces");
assert.deepEqual(rankVideoTopics([],now),[]);
const bloggerYouTubePost = {id:"blogger-youtube-copy",url:"https://creator.example.test/2026/12/youtube-post.html",title:"My video post",labels:["YouTube"],published:ago(1),author:"A",authorUrl:"https://x.test/a",video:"https://www.youtube.com/embed/abcdefghijk",provider:"blogger"};
const connectedYouTubeVideo = {id:"youtube-source-copy",url:"https://www.youtube.com/watch?v=abcdefghijk",title:"My video post",labels:["YouTube"],published:ago(2),author:"A",authorUrl:"https://x.test/a",video:"https://www.youtube.com/watch?v=abcdefghijk",provider:"youtube"};
const sameCreatorCopies = rankVideoFeed([connectedYouTubeVideo,bloggerYouTubePost],{mode:"latest",now});
assert.equal(sameCreatorCopies.length,1,"a YouTube upload embedded in its owner's Blogger post must not appear twice");
assert.equal(sameCreatorCopies[0].provider,"blogger","keep the owner's Blogger post when both sources belong to the same creator");
const differentCreatorCopy = {...connectedYouTubeVideo,author:"Original channel",authorUrl:"https://youtube.example.test/channel"};
const crossCreatorCopies = rankVideoFeed([bloggerYouTubePost,differentCreatorCopy],{mode:"latest",now});
assert.equal(crossCreatorCopies.length,1,"the same YouTube asset must be deduplicated across different source records");
assert.equal(crossCreatorCopies[0].provider,"youtube","preserve original YouTube-channel attribution when the Blogger post belongs to another creator");
const followingCopies = rankVideoFeed([bloggerYouTubePost,differentCreatorCopy],{mode:"following",followedAuthors:["https://x.test/a"],now});
assert.equal(followingCopies.length,1,"Following filters must run before cross-source deduplication");
assert.equal(followingCopies[0].provider,"blogger","a followed Blogger creator's post remains visible even if the original YouTube channel is not followed");

console.log("Shared public video ranking and topic ordering tests passed.");

const mixedSources = [
 ...Array.from({length:45},(_,i)=>({id:"yt"+i,url:"https://www.youtube.com/watch?v="+String(i).padStart(11,"a"),title:"YouTube clip "+i,labels:["YouTube","yt-topic-"+i],published:ago(i),author:"YT"+i,authorUrl:"https://yt.test/"+i})),
 ...Array.from({length:45},(_,i)=>({id:"bl"+i,url:"https://creator"+i+".blogspot.com/2026/12/post.html",title:"Blogger clip "+i,labels:["blogger-topic-"+i],published:ago(i+0.1),author:"BL"+i,authorUrl:"https://bl.test/"+i}))
];
const mixedRanked=rankVideoFeed(mixedSources,{mode:"for-you",now});
const youtubeRanked=mixedRanked.filter(video=>video.labels.includes("YouTube"));
const bloggerRanked=mixedRanked.filter(video=>!video.labels.includes("YouTube"));
assert.ok(youtubeRanked.length>0&&bloggerRanked.length>0,"For You video ranking retains every eligible provider");
const rankedFront=mixedRanked.slice(0,55);
const youtubeFront=rankedFront.filter(video=>video.labels.includes("YouTube")).length;
const bloggerFront=rankedFront.length-youtubeFront;
assert.ok(youtubeFront>=20&&youtubeFront<=35,"For You must not force a fixed provider ratio");
assert.ok(bloggerFront>=20&&bloggerFront<=35,"Blogger and external discovery sources compete on relevance, freshness and diversity");
assert.equal(mixedRanked.length,90,"all eligible videos remain available after ranking");
const latestMixed=rankVideoFeed(mixedSources,{mode:"latest",now});
assert.ok(latestMixed.every((video,index)=>index===0||Date.parse(latestMixed[index-1].published)>=Date.parse(video.published)),"Latest is strictly chronological across providers");
assert.equal(latestMixed.length,90,"Latest does not hide eligible items behind a provider allocation");
console.log(JSON.stringify({
  benchmark:"provider-neutral video discovery",
  forYouLead:rankedFront.length,
  youtubeInLead:youtubeFront,
  bloggerInLead:bloggerFront,
  forYouInventory:mixedRanked.length,
  latestInventory:latestMixed.length,
  latestChronological:true,
},null,2));
