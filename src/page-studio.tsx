import React from "react";
import "./page-studio.css";
type TeamMember={user_id:string;role:string;created_at:string;display_name:string;username?:string|null;avatar_url?:string|null};
type SearchMember={id:string;display_name:string;username?:string|null;avatar_url?:string|null};
type DailyPost={day:string;posts:number};
type PageAnalytics={page:{id:string;name:string};actorRole:string;totals:{followers:number;new_followers_30d:number;published_posts:number;published_posts_30d:number;team_members:number};dailyPosts:DailyPost[];recentPosts:Array<{id:string;body:string;created_at:string;display_name:string}>};
export function PageStudio({apiBase,pageId,signedIn,onSignIn}:{apiBase:string;pageId:string;signedIn:boolean;onSignIn:()=>void}){
 const [tab,setTab]=React.useState<"analytics"|"team">("analytics");
 const [team,setTeam]=React.useState<TeamMember[]>([]);
 const [analytics,setAnalytics]=React.useState<PageAnalytics|null>(null);
 const [actorRole,setActorRole]=React.useState("");
 const [loading,setLoading]=React.useState(true);
 const [message,setMessage]=React.useState("");
 const [search,setSearch]=React.useState("");
 const [results,setResults]=React.useState<SearchMember[]>([]);
 const [selected,setSelected]=React.useState<SearchMember|null>(null);
 const [role,setRole]=React.useState<"admin"|"editor"|"analyst">("editor");
 const [busy,setBusy]=React.useState(false);
 const [searchBusy,setSearchBusy]=React.useState(false);
 const load=React.useCallback(async()=>{
  if(!signedIn){setLoading(false);return}
  setLoading(true);
  try{
   const [tr,ar]=await Promise.all([
    fetch(apiBase+"/api/pages/team?pageId="+encodeURIComponent(pageId),{credentials:"include"}),
    fetch(apiBase+"/api/pages/analytics?pageId="+encodeURIComponent(pageId),{credentials:"include"})
   ]);
   const [td,ad]=await Promise.all([tr.json(),ar.json()]);
   if(tr.ok){setTeam(td.team||[]);setActorRole(td.actorRole||"")}
   else if(tr.status!==403)throw Error(td.error||"Page team could not load");
   if(ar.ok)setAnalytics(ad);else if(ar.status!==403)throw Error(ad.error||"Page analytics could not load");
   if(!tr.ok&&tr.status===403&&!ar.ok&&ar.status===403)setMessage("Page Studio is available to Page owners, admins and appointed analysts.");
  }catch(error){setMessage(error instanceof Error?error.message:"Page Studio could not load")}
  finally{setLoading(false)}
 },[apiBase,pageId,signedIn]);
 React.useEffect(()=>{void load()},[load]);
 const searchMembers=async(event:React.FormEvent)=>{event.preventDefault();if(search.trim().length<2)return;setSearchBusy(true);setMessage("");try{const r=await fetch(apiBase+"/api/members?q="+encodeURIComponent(search.trim()),{credentials:"include"});const d=await r.json();if(!r.ok)throw Error(d.error||"Member search failed");setResults((d.members||[]).slice(0,12))}catch(error){setMessage(error instanceof Error?error.message:"Member search failed")}finally{setSearchBusy(false)}};
 const saveMember=async(userId:string,nextRole:string)=>{setBusy(true);setMessage("");try{const r=await fetch(apiBase+"/api/pages/team",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({pageId,userId,role:nextRole,action:"set-role"})});const d=await r.json();if(!r.ok)throw Error(d.error||"Team role could not be saved");setSelected(null);setResults([]);setSearch("");await load();setMessage("Page team updated.")}catch(error){setMessage(error instanceof Error?error.message:"Team role could not be saved")}finally{setBusy(false)}};
 const removeMember=async(member:TeamMember)=>{if(!window.confirm("Remove "+member.display_name+" from this Page team?"))return;setBusy(true);setMessage("");try{const r=await fetch(apiBase+"/api/pages/team",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:JSON.stringify({pageId,userId:member.user_id,action:"remove"})});const d=await r.json();if(!r.ok)throw Error(d.error||"Team member could not be removed");await load();setMessage("Team member removed.")}catch(error){setMessage(error instanceof Error?error.message:"Team member could not be removed")}finally{setBusy(false)}};
 if(!signedIn)return <section className="page-studio"><div className="page-studio-heading"><div><span>PAGE STUDIO</span><h3>Understand and grow your Page</h3><p>Sign in to view Page performance and team tools.</p></div><button type="button" onClick={onSignIn}>Sign in</button></div></section>;
 const maxDaily=Math.max(1,...(analytics?.dailyPosts||[]).map(item=>item.posts));
 return <section className="page-studio">
  <div className="page-studio-heading"><div><span>PAGE STUDIO</span><h3>Run your Page like a real publication</h3><p>Publishing performance, audience growth and team access in one workspace.</p></div><button type="button" onClick={()=>void load()} disabled={loading}>↻ Refresh</button></div>
  <nav className="page-studio-tabs" aria-label="Page Studio sections"><button type="button" className={tab==="analytics"?"active":""} onClick={()=>setTab("analytics")}>Performance</button><button type="button" className={tab==="team"?"active":""} onClick={()=>setTab("team")}>Team & permissions</button></nav>
  {message&&<p className="page-studio-message" role="status">{message}</p>}
  {loading?<p className="panel-empty">Loading Page Studio…</p>:tab==="analytics"?analytics?<><div className="page-studio-metrics"><article><span>Followers</span><b>{Number(analytics.totals.followers||0).toLocaleString()}</b><small>+{Number(analytics.totals.new_followers_30d||0).toLocaleString()} in 30 days</small></article><article><span>Published updates</span><b>{Number(analytics.totals.published_posts||0).toLocaleString()}</b><small>{Number(analytics.totals.published_posts_30d||0).toLocaleString()} in 30 days</small></article><article><span>Team members</span><b>{Number(analytics.totals.team_members||0).toLocaleString()}</b><small>Owners, admins, editors and analysts</small></article></div><section className="page-studio-chart"><div><b>Publishing activity</b><small>Visible Page updates · last 30 days</small></div>{analytics.dailyPosts.length?<div className="page-studio-bars">{analytics.dailyPosts.map(item=><div key={item.day} title={item.day+": "+item.posts+" posts"}><span style={{height:Math.max(5,(item.posts/maxDaily)*100)+"%"}}/><small>{item.day.slice(5)}</small></div>)}</div>:<p className="panel-empty">Publishing activity will appear here when your Page posts updates.</p>}</section><section className="page-studio-recent"><b>Recent publishing</b>{analytics.recentPosts.length?analytics.recentPosts.map(post=><article key={post.id}><div><b>{post.display_name}</b><small>{new Date(post.created_at.replace(" ","T")+"Z").toLocaleString()}</small></div><p>{post.body}</p></article>):<p className="panel-empty">No published updates yet.</p>}</section></>:<p className="panel-empty">Performance analytics are available to the Page owner, admins and appointed analysts.</p>:<section className="page-studio-team"><div className="page-studio-team-intro"><div><b>People who run this Page</b><p>Give trusted contributors only the access they need. Owners keep final control.</p></div>{actorRole&&<span>{actorRole.toUpperCase()}</span>}</div>{actorRole==="owner"||actorRole==="admin"?<><form className="page-studio-invite" onSubmit={searchMembers}><label>Find a Testagram member<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search by name or @username" minLength={2}/></label><button type="submit" disabled={searchBusy||search.trim().length<2}>{searchBusy?"Searching…":"Find member"}</button></form>{results.length>0&&<div className="page-studio-search-results">{results.map(member=><article key={member.id}><span>{member.avatar_url?<img src={member.avatar_url} alt=""/>:(member.display_name||"T").slice(0,1)}</span><div><b>{member.display_name}</b><small>{member.username?"@"+member.username:"Testagram member"}</small></div><button type="button" onClick={()=>setSelected(member)}>Choose</button></article>)}</div>}{selected&&<form className="page-studio-role-form" onSubmit={event=>{event.preventDefault();void saveMember(selected.id,role)}}><div><b>Add {selected.display_name}</b><small>Assign the minimum access they need.</small></div><select value={role} onChange={event=>setRole(event.target.value as "admin"|"editor"|"analyst")}><option value="editor">Editor · publish updates</option><option value="analyst">Analyst · view performance</option>{actorRole==="owner"&&<option value="admin">Admin · manage the Page team</option>}</select><button type="submit" disabled={busy}>{busy?"Saving…":"Add to team"}</button><button type="button" onClick={()=>setSelected(null)}>Cancel</button></form>}</>:<p className="panel-empty">You can view Page performance but cannot manage team permissions.</p>}{team.length?<div className="page-studio-member-list">{team.map(member=><article key={member.user_id}><span>{member.avatar_url?<img src={member.avatar_url} alt=""/>:(member.display_name||"T").slice(0,1)}</span><div><b>{member.display_name}</b><small>{member.username?"@"+member.username:"Page team member"} · Added {new Date(member.created_at.replace(" ","T")+"Z").toLocaleDateString()}</small></div><strong>{member.role}</strong>{member.role!=="owner"&&(actorRole==="owner"||(actorRole==="admin"&&["editor","analyst"].includes(member.role)))&&<button type="button" disabled={busy} onClick={()=>void removeMember(member)}>Remove</button>}</article>)}</div>:<p className="panel-empty">Page team details are not available for this account.</p>}</section>}
 </section>;
}
