import React from "react";
import { PageStudio } from "./page-studio";
import "./page-experience.css";

type PageInfo={id:string;owner_id:string;name:string;slug:string;description:string;category:string;avatar_url?:string|null;cover_url?:string|null;followers:number;owner_name:string;can_post:number};
type PagePost={id:string;body:string;created_at:string;user_id:string;display_name:string;avatar_url:string|null};
type Follower={id:string;display_name:string;username?:string|null;avatar_url:string|null;followed_at:string};
export type PageSection="overview"|"posts"|"about"|"followers"|"team"|"insights";

const sections:Array<{id:PageSection;label:string;hint:string}>=[
 {id:"overview",label:"Overview",hint:"The Page at a glance"},
 {id:"posts",label:"Posts",hint:"Published updates"},
 {id:"about",label:"About",hint:"Story and identity"},
 {id:"followers",label:"Followers",hint:"Your audience"},
 {id:"team",label:"Team",hint:"People behind the Page"},
 {id:"insights",label:"Insights",hint:"Performance and growth"}
];
const dateLabel=(value:string)=>{const date=new Date(value.replace(" ","T")+"Z");return Number.isNaN(date.getTime())?"Recently":date.toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})};

export function PageExperience({apiBase,page,posts,section,signedIn,onSectionChange,followed,publishing,draft,onDraftChange,onPublish,onToggleFollow,onSignIn,onOpenGroups}:{apiBase:string;page:PageInfo;posts:PagePost[];section:PageSection;signedIn:boolean;onSectionChange:(section:PageSection)=>void;followed:boolean;publishing:boolean;draft:string;onDraftChange:(value:string)=>void;onPublish:(event:React.FormEvent)=>void;onToggleFollow:()=>void;onSignIn:()=>void;onOpenGroups:()=>void}){
 const [followers,setFollowers]=React.useState<Follower[]>([]);
 const [followersTotal,setFollowersTotal]=React.useState(Number(page.followers)||0);
 const [followersLoading,setFollowersLoading]=React.useState(false);
 const [followersError,setFollowersError]=React.useState("");
 React.useEffect(()=>{setFollowersTotal(Number(page.followers)||0)},[page.id,page.followers]);
 React.useEffect(()=>{
  if(section!=="followers")return;
  let live=true;setFollowersLoading(true);setFollowersError("");
  fetch(apiBase+"/api/pages/followers?pageId="+encodeURIComponent(page.id),{credentials:"include"})
   .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||"Followers could not be loaded");return data})
   .then(data=>{if(live){setFollowers(data.followers||[]);setFollowersTotal(Number(data.total)||0)}})
   .catch(error=>{if(live)setFollowersError(error instanceof Error?error.message:"Followers could not be loaded")})
   .finally(()=>{if(live)setFollowersLoading(false)});
  return()=>{live=false};
 },[apiBase,page.id,section]);
 const latest=posts.slice(0,3);
 const avatar=page.avatar_url?<img src={page.avatar_url} alt="" />:<span>{page.name.slice(0,1).toUpperCase()}</span>;
 const publisher= <form className="page-experience-publisher" onSubmit={onPublish}>
  <div className="page-experience-publisher-title"><span className="page-experience-avatar">{avatar}</span><div><b>Publishing as {page.name}</b><small>Share a story, announcement or update with your followers.</small></div></div>
  <textarea value={draft} onChange={event=>onDraftChange(event.target.value)} placeholder="What is happening at your Page?" maxLength={5000} rows={4}/>
  <div><small>{draft.length.toLocaleString()}/5,000</small><button type="submit" disabled={publishing||!draft.trim()}>{publishing?"Publishing…":"Publish update ↗"}</button></div>
 </form>;
 const timeline=<div className="page-experience-timeline">{posts.map(post=><article className="page-experience-post" key={post.id}><header><span className="page-experience-avatar">{avatar}</span><div><b>{page.name}</b><small>{dateLabel(post.created_at)} · Official Page update</small></div><span className="page-experience-post-kind">UPDATE</span></header><p>{post.body}</p><footer><span>Published by {post.display_name}</span><span>Visible to the Testagram community</span></footer></article>)}{!posts.length&&<div className="page-experience-empty"><span>✦</span><h3>Your publication starts here</h3><p>There are no public updates yet. Publish the first story to give followers something to discover.</p>{page.can_post===1&&<button type="button" onClick={()=>onSectionChange("posts")}>Create the first update</button>}</div>}</div>;
 return <section className="page-experience">
  <header className="page-experience-cover" style={page.cover_url?{backgroundImage:"linear-gradient(90deg,rgba(10,16,28,.78),rgba(10,16,28,.12)),url("+JSON.stringify(page.cover_url)+")"}:undefined}>
   <div className="page-experience-cover-copy"><span>TESTAGRAM PUBLICATION · {page.category.toUpperCase()}</span><h1>{page.name}</h1><p>{page.description||"A publication and community space on Testagram."}</p></div>
   <div className="page-experience-brand">{avatar}</div>
  </header>
  <div className="page-experience-identity"><div><span className="page-experience-kicker">{page.category||"Community"} · PUBLIC PAGE</span><h2>{page.name}</h2><p>Managed by {page.owner_name}</p></div><button type="button" className={followed?"is-following":""} onClick={onToggleFollow}>{followed?"✓ Following":"＋ Follow Page"}</button></div>
  <div className="page-experience-stats"><button type="button" onClick={()=>onSectionChange("followers")}><b>{followersTotal.toLocaleString()}</b><span>Followers</span></button><button type="button" onClick={()=>onSectionChange("posts")}><b>{posts.length.toLocaleString()}</b><span>Updates</span></button><button type="button" onClick={()=>onSectionChange("about")}><b>{page.category||"General"}</b><span>Category</span></button></div>
  <nav className="page-experience-nav" aria-label="Page sections">{sections.map(item=><button key={item.id} type="button" className={section===item.id?"active":""} aria-current={section===item.id?"page":undefined} onClick={()=>onSectionChange(item.id)}><b>{item.label}</b><small>{item.hint}</small></button>)}</nav>
  <div className="page-experience-content">
   {section==="overview"&&<div className="page-experience-overview"><div className="page-experience-main-column"><section className="page-experience-panel"><div className="page-experience-panel-heading"><div><span>THE LATEST</span><h3>From {page.name}</h3></div><button type="button" onClick={()=>onSectionChange("posts")}>All posts ↗</button></div>{latest.length?latest.map(post=><article className="page-experience-latest" key={post.id}><small>{dateLabel(post.created_at)}</small><p>{post.body}</p><button type="button" onClick={()=>onSectionChange("posts")}>Open update →</button></article>):<div className="page-experience-empty compact"><h3>Make the first announcement</h3><p>Give visitors a reason to follow this Page.</p>{page.can_post===1&&<button type="button" onClick={()=>onSectionChange("posts")}>Write an update</button>}</div>}</section><section className="page-experience-panel"><div className="page-experience-panel-heading"><div><span>ABOUT THE PUBLICATION</span><h3>What this Page stands for</h3></div><button type="button" onClick={()=>onSectionChange("about")}>Read more ↗</button></div><p>{page.description||"Add a clear description so visitors understand what this Page publishes and who it serves."}</p></section></div><aside className="page-experience-side-column"><section className="page-experience-panel"><span className="page-experience-kicker">GROW YOUR NETWORK</span><h3>Turn followers into a community</h3><p>Discover Testagram groups where people discuss ideas, ask questions and build relationships around shared interests.</p><button type="button" onClick={onOpenGroups}>Explore Groups ↗</button></section><section className="page-experience-panel"><span className="page-experience-kicker">PAGE MANAGEMENT</span><h3>Run this like a publication</h3><p>Bring collaborators into your workflow and follow audience growth from one workspace.</p><div className="page-experience-shortcuts"><button type="button" onClick={()=>onSectionChange("team")}>Manage team →</button><button type="button" onClick={()=>onSectionChange("insights")}>View insights →</button></div></section></aside></div>}
   {section==="posts"&&<div className="page-experience-posts">{page.can_post===1?publisher:<div className="page-experience-follow-note">Follow {page.name} to keep up with new publications and announcements.</div>}{timeline}</div>}
   {section==="about"&&<div className="page-experience-about"><article className="page-experience-panel"><span className="page-experience-kicker">OUR STORY</span><h3>About {page.name}</h3><p>{page.description||"This Page has not added its publication description yet."}</p></article><article className="page-experience-panel"><span className="page-experience-kicker">PAGE DETAILS</span><dl><div><dt>Category</dt><dd>{page.category||"Community"}</dd></div><div><dt>Page owner</dt><dd>{page.owner_name}</dd></div><div><dt>Followers</dt><dd>{followersTotal.toLocaleString()}</dd></div><div><dt>Page type</dt><dd>Public Testagram Page</dd></div><div><dt>Updates published</dt><dd>{posts.length.toLocaleString()}</dd></div></dl></article></div>}
   {section==="followers"&&<section className="page-experience-panel page-experience-followers"><div className="page-experience-panel-heading"><div><span>YOUR AUDIENCE</span><h3>People following {page.name}</h3><p>{followersTotal.toLocaleString()} followers</p></div></div>{followersLoading?<p className="page-experience-muted">Loading followers…</p>:followersError?<p className="page-experience-error">{followersError}</p>:followers.length?<div className="page-experience-follower-grid">{followers.map(person=><article key={person.id}><span className="page-experience-follower-avatar">{person.avatar_url?<img src={person.avatar_url} alt=""/>:(person.display_name||"T").slice(0,1)}</span><div><b>{person.display_name}</b><small>{person.username?"@"+person.username:"Testagram member"}</small></div><time>{dateLabel(person.followed_at)}</time></article>)}</div>:<div className="page-experience-empty compact"><h3>Your audience is waiting to grow</h3><p>New followers will appear here as people discover this Page.</p></div>}</section>}
   {section==="team"&&<PageStudio apiBase={apiBase} pageId={page.id} signedIn={signedIn} onSignIn={onSignIn} initialTab="team"/>}
   {section==="insights"&&<PageStudio apiBase={apiBase} pageId={page.id} signedIn={signedIn} onSignIn={onSignIn} initialTab="analytics"/>}
  </div>
 </section>;
}
