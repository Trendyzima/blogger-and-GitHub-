import React from "react";
import "./discovery.css";

type PostSignal = { title:string; labels:string[]; published?:string; html?:string };
type RankedTag = { tag:string; count:number; score:number };
type RankedTopic = { term:string; count:number; score:number };
const STOP = new Set("about after again all also and any are around as at back be because been before being between both but by can could did do does down each few for from further get got had has have he her here him his how i if in into is it its just less many may me might more most much must my no nor not of off on once one only or other our out over own same she should since so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who why will with within without would you your".split(" "));

export function DiscoveryInsights({posts,onHashtag,onTopic}:{posts:PostSignal[];onHashtag:(tag:string)=>void;onTopic:(topic:string)=>void}){
 const ranked=React.useMemo(()=>{
  const tags=new Map<string,RankedTag>(),topics=new Map<string,RankedTopic>();
  const now=Date.now();
  for(const post of posts){
   const published=post.published?new Date(post.published).getTime():now;
   const age=Number.isFinite(published)?Math.max(0,(now-published)/86400000):30;
   const weight=1/(1+age/7);
   for(const raw of post.labels||[]){
    const tag=raw.replace(/^#/,"").trim();
    if(!tag)continue;
    const key=tag.toLocaleLowerCase();
    const found=tags.get(key)||{tag,count:0,score:0};
    found.count+=1;found.score+=weight;tags.set(key,found);
   }
   const title=(post.title||"").toLocaleLowerCase();
   const seen=new Set(title.match(/[\p{L}\p{N}-]{3,}/gu)||[]);
   for(const term of seen){
    if(STOP.has(term)||/^\d+$/.test(term))continue;
    const found=topics.get(term)||{term,count:0,score:0};
    found.count+=1;found.score+=weight;topics.set(term,found);
   }
  }
  const sort=(a:RankedTag|RankedTopic,b:RankedTag|RankedTopic)=>b.score-a.score||b.count-a.count;
  return {tags:Array.from(tags.values()).sort(sort).slice(0,12),topics:Array.from(topics.values()).sort(sort).slice(0,10)};
 },[posts]);
 return <section className="discovery-insights" aria-label="Testagram discovery intelligence">
  <div className="discovery-heading"><div><span className="eyebrow">TRENDING DISCOVERY</span><h3>What the community is discussing</h3><p>Signals are calculated from posts already loaded in Testagram, using recency and repeated topics—not likes or manufactured engagement.</p></div><span className="discovery-source">Live feed signals</span></div>
  <div className="discovery-columns">
   <div><h4>Hashtag suggestions</h4><div className="discovery-chips">{ranked.tags.length?ranked.tags.map(item=><button key={item.tag} onClick={()=>onHashtag(item.tag)}>#{item.tag}<small>{item.count}</small></button>):<span className="discovery-empty">Hashtags appear as posts load.</span>}</div></div>
   <div><h4>Rising discussion topics</h4><div className="discovery-topics">{ranked.topics.length?ranked.topics.map((item,index)=><button key={item.term} onClick={()=>onTopic(item.term)}><b>{index+1}</b><span>{item.term}<small>{item.count} post titles</small></span></button>):<span className="discovery-empty">Topics appear as posts load.</span>}</div></div>
  </div>
  <footer className="discovery-footer">Analyzed {posts.length} posts currently loaded in the feed. Personalized ranking and member preferences remain with Testagram's existing feed engine.</footer>
 </section>;
}
