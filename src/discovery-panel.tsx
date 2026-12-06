import React from "react";
import "./discovery.css";

type Tag = { tag:string; count:number; score:number; last_seen?:string };
type Topic = { term:string; count:number; score:number; last_seen?:string };
type Snapshot = { generated_at:string|null; posts_analyzed:number; trending_hashtags:Tag[]; trending_topics:Topic[]; suggested_hashtags:{tag:string;reason:string;post_count:number}[] };

export function DiscoveryInsights({onHashtag,onTopic}:{onHashtag:(tag:string)=>void;onTopic:(topic:string)=>void}){
 const [data,setData]=React.useState<Snapshot|null>(null);
 const [error,setError]=React.useState("");
 const [loading,setLoading]=React.useState(true);
 React.useEffect(()=>{
  const controller=new AbortController();
  fetch(import.meta.env.BASE_URL+"discovery/trending.json",{cache:"no-store",signal:controller.signal})
   .then(r=>{if(!r.ok)throw new Error("Discovery snapshot is not available yet.");return r.json() as Promise<Snapshot>})
   .then(value=>{if(!controller.signal.aborted)setData(value)})
   .catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Discovery snapshot unavailable")})
   .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
  return()=>controller.abort();
 },[]);
 return <section className="discovery-insights" aria-label="Testagram discovery intelligence">
  <div className="discovery-heading"><div><span className="eyebrow">LIVE DISCOVERY</span><h3>What the community is discussing</h3><p>Based on recent public Blogger posts and labels. Not paid or manufactured engagement.</p></div><span className="discovery-source">Editorial signals</span></div>
  {loading&&<p className="discovery-empty">Refreshing discovery signals…</p>}
  {!loading&&error&&<p className="discovery-empty">{error} Trending topics from the loaded feed remain available below.</p>}
  {data&&<>
   <div className="discovery-columns">
    <div><h4>Trending hashtags</h4><div className="discovery-chips">{data.trending_hashtags.slice(0,12).map(item=><button key={item.tag} onClick={()=>onHashtag(item.tag)}>#{item.tag}<small>{item.count}</small></button>)}</div></div>
    <div><h4>Rising discussion topics</h4><div className="discovery-topics">{data.trending_topics.slice(0,10).map((item,index)=><button key={item.term} onClick={()=>onTopic(item.term)}><b>{index+1}</b><span>{item.term}<small>{item.count} recent title mentions</small></span></button>)}</div></div>
   </div>
   <footer className="discovery-footer">{data.posts_analyzed} public posts analyzed{data.generated_at?" · refreshed "+new Date(data.generated_at).toLocaleString():""}</footer>
  </>}
 </section>;
}
