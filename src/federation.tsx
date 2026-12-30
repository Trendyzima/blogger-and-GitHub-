import React from "react";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { FederatedDiscoveryCard, FederatedRemoteAttachment } from "./federated-feed-card";
import "./federation.css";

const API_BASE = import.meta.env.VITE_FLIXNET_API_URL || "https://api.blueski.top";
function safeFederationHttpsUrl(value:string):string {
 try {
  const url=new URL(value),host=url.hostname.toLowerCase();
  const privateHost=host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)||host.startsWith("[");
  return url.protocol==="https:"&&!url.username&&!url.password&&(!url.port||url.port==="443")&&!privateHost?url.href:"";
 } catch { return ""; }
}

const CURATED_INSTANCE_CANDIDATES = [{"domain":"mastodon.social","region":"Global","software":"Mastodon"},{"domain":"pixelfed.social","region":"Global","software":"Pixelfed"},{"domain":"pixelfed.tokyo","region":"East Asia","software":"Pixelfed"},{"domain":"lemmy.world","region":"Global","software":"Lemmy"},{"domain":"infosec.exchange","region":"North America","software":"Mastodon"},{"domain":"mstdn.jp","region":"East Asia","software":"Mastodon"},{"domain":"mstdn.social","region":"Global","software":"Mastodon"},{"domain":"mas.to","region":"Europe","software":"Mastodon"},{"domain":"hachyderm.io","region":"North America","software":"Mastodon"},{"domain":"misskey.io","region":"East Asia","software":"Misskey"},{"domain":"fosstodon.org","region":"North America","software":"Mastodon"},{"domain":"misskey.design","region":"East Asia","software":"Misskey"},{"domain":"social.vivaldi.net","region":"Europe","software":"Mastodon"},{"domain":"fedibird.com","region":"Japan","software":"Fedibird"},{"domain":"wirtube.de","region":"Europe","software":"PeerTube"}] as const;
type FederationSettings = { enabled:boolean; acceptFollowRequests:boolean; actorUrl:string|null; webfingerHandle:string|null; mediaStorage:string; metadataStorage:string };
type DiscoveredInstance = {domain:string;url:string;software:string|null;version:string|null;title:string;description:string;users:number|null;activeMonth:number|null;statuses:number|null;languages:string[];peers:string[];discoveredAt:string;healthStatus?:string;suggested?:boolean};
type FollowRequest = { remote_actor_url:string; display_name:string; preferred_username:string; domain:string; avatar_url:string|null; created_at:string };
type PublishedPost = { post_key:string; object_id:string; canonical_url:string; published_at:string };
type RemotePost = { object_id:string; actor_url:string; content_text:string; canonical_url:string|null; published_at:string; in_reply_to:string|null; likes:number; liked?:number; boosted?:number; kind?:string; boosted_by?:string; boost_activity_id?:string; boosted_at?:string; display_name:string; preferred_username:string; domain:string; attachments:Array<{type:string;mediaType:string;name:string;url:string;storage:string;importRequired:boolean}> };
async function api<T>(path:string,init:RequestInit={}):Promise<T>{
 const response=await fetch(API_BASE+path,{...init,credentials:"include",headers:{"content-type":"application/json",...(init.headers||{})}});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response"}));
 const payload=data&&typeof data==="object"?data as Record<string,unknown>:{};
 if(!response.ok){
  const details=[typeof payload.error==="string"?payload.error:"Federation request failed","HTTP "+response.status,
   typeof payload.diagnosticCode==="string"?"code: "+payload.diagnosticCode:"",
   typeof payload.requestId==="string"?"request: "+payload.requestId:""].filter(Boolean);
  throw new Error(details.join(" · "));
 }
 return data as T;
}
function ago(value:string){const time=new Date(value).getTime();if(!Number.isFinite(time))return "Recently";const minutes=Math.max(1,Math.floor((Date.now()-time)/60000));return minutes<60?minutes+"m ago":minutes<1440?Math.floor(minutes/60)+"h ago":Math.floor(minutes/1440)+"d ago";}

export function FederationPanel({signedIn,onOpenPostByKey,focusObjectId}:{signedIn:boolean;onOpenPostByKey:(key:string)=>void;focusObjectId?:string}){
 const [settings,setSettings]=React.useState<FederationSettings|null>(null);
 const [requests,setRequests]=React.useState<FollowRequest[]>([]);
 const [posts,setPosts]=React.useState<RemotePost[]>([]);
 const [publishedPosts,setPublishedPosts]=React.useState<PublishedPost[]>([]);
 const [actorUrl,setActorUrl]=React.useState("");
 const [instanceDomain,setInstanceDomain]=React.useState("");
 const [discoveredInstance,setDiscoveredInstance]=React.useState<DiscoveredInstance|null>(null);
 const instanceCandidates=React.useMemo(()=>{const candidates=new Map<string,{domain:string;region:string;software:string}>();for(const item of CURATED_INSTANCE_CANDIDATES)candidates.set(item.domain,{...item});for(const peer of discoveredInstance?.peers||[])if(!candidates.has(peer))candidates.set(peer,{domain:peer,region:"Discovered peer",software:"ActivityPub"});return Array.from(candidates.values())},[discoveredInstance]);
 const [discovering,setDiscovering]=React.useState(false);
 const [postKey,setPostKey]=React.useState("");
 const [busy,setBusy]=React.useState(false);
 const [loading,setLoading]=React.useState(false);
 const [message,setMessage]=React.useState("");
 const [error,setError]=React.useState("");
 const refresh=React.useCallback(async()=>{
  if(!signedIn)return;
  setLoading(true);setError("");
  try{
   // A single unavailable federation section must not blank the other sections.
   // Keep each endpoint's failure visible, including the Worker diagnostic code
   // and request ID, so production 500s can be traced without exposing internals.
   const [s,r,f,p]=await Promise.allSettled([
    api<FederationSettings>("/api/federation/settings"),
    api<{requests:FollowRequest[]}>("/api/federation/follow-requests"),
    api<{posts:RemotePost[]}>("/api/federation/feed?"+(focusObjectId?"objectId="+encodeURIComponent(focusObjectId):"limit=30")),
    api<{posts:PublishedPost[]}>("/api/federation/published")
   ]);
   const failures:string[]=[];
   if(s.status==="fulfilled")setSettings(s.value);else failures.push("Settings: "+(s.reason instanceof Error?s.reason.message:"request failed"));
   if(r.status==="fulfilled")setRequests(r.value.requests||[]);else failures.push("Follow requests: "+(r.reason instanceof Error?r.reason.message:"request failed"));
   if(f.status==="fulfilled")setPosts(f.value.posts||[]);else failures.push("Remote feed: "+(f.reason instanceof Error?f.reason.message:"request failed"));
   if(p.status==="fulfilled")setPublishedPosts(p.value.posts||[]);else failures.push("Published posts: "+(p.reason instanceof Error?p.reason.message:"request failed"));
   setError(failures.length?"Some federation sections could not load. "+failures.join(" | "):"");
  }catch(e){setError(e instanceof Error?e.message:"Could not load federation data")}
  finally{setLoading(false)}
 },[signedIn,focusObjectId]);
 React.useEffect(()=>{void refresh()},[refresh]);
 React.useEffect(()=>{if(!focusObjectId||loading)return;const frame=window.requestAnimationFrame(()=>{const target=document.querySelector(`[data-federation-object="${CSS.escape(focusObjectId)}"]`);target?.scrollIntoView({behavior:"smooth",block:"center"})});return()=>window.cancelAnimationFrame(frame)},[focusObjectId,loading,posts]);
 async function save(next:Partial<FederationSettings>){
  if(!settings)return;setBusy(true);setError("");setMessage("");
  try{
   const updated=await api<FederationSettings>("/api/federation/settings",{method:"POST",body:JSON.stringify({enabled:next.enabled??settings.enabled,acceptFollowRequests:next.acceptFollowRequests??settings.acceptFollowRequests})});
   setSettings(updated);setMessage(updated.enabled?"Fediverse sharing is enabled. Your existing posts were not automatically published.":"Fediverse sharing is disabled; revocation activities have been queued.");
  }catch(e){setError(e instanceof Error?e.message:"Could not save federation settings")}
  finally{setBusy(false)}
 }
 async function publish(){
  const value=postKey.trim();if(!value)return;setBusy(true);setError("");setMessage("");
  try{
   const result=await api<{published:boolean;updated?:boolean;alreadyPublished?:boolean}>("/api/federation/publish",{method:"POST",body:JSON.stringify({postKey:value})});
   setMessage(result.updated?"Your edited Blogger post was sent to Fediverse followers as an Update.":result.alreadyPublished?"This Blogger post is already shared and has no new changes.":"Your Blogger post was shared with your accepted Fediverse followers.");setPostKey("");
  }catch(e){setError(e instanceof Error?e.message:"Could not share this Blogger post")}
  finally{setBusy(false)}
 }
 async function syncPost(postKey:string){
  setBusy(true);setError("");setMessage("");
  try{
   const result=await api<{updated?:boolean;alreadyPublished?:boolean}>("/api/federation/publish",{method:"POST",body:JSON.stringify({postKey})});
   setMessage(result.updated?"Latest Blogger edits were sent to your Fediverse followers.":"The shared post is already up to date.");
  }catch(e){setError(e instanceof Error?e.message:"Could not sync the Blogger post")}
  finally{setBusy(false)}
 }
 async function unpublish(postKey:string){
  setBusy(true);setError("");setMessage("");
  try{await api("/api/federation/unpublish",{method:"POST",body:JSON.stringify({postKey})});setPublishedPosts(v=>v.filter(p=>p.post_key!==postKey));setMessage("The post was withdrawn from your Fediverse outbox and Delete activities were queued for followers.")}
  catch(e){setError(e instanceof Error?e.message:"Could not withdraw the shared post")}
  finally{setBusy(false)}
 }
 async function rotateSigningKey(){
  if(!window.confirm("Rotate your ActivityPub signing key? Your actor URL and followers stay the same. The previous public key remains available for 30 days while remote servers refresh."))return;
  setBusy(true);setError("");setMessage("");
  try{
   const result=await api<{rotated:boolean;keyId:string;previousKeyAcceptedUntil:string;actorUpdateQueued:number}>("/api/federation/keys/rotate",{method:"POST"});
   const until=new Date(result.previousKeyAcceptedUntil).toLocaleString();
   setMessage("Signing key rotated. Your actor identity and followers are unchanged. Previous key remains accepted until "+until+". Actor updates queued for "+result.actorUpdateQueued+" followers.");
  }catch(e){setError(e instanceof Error?e.message:"Could not rotate the ActivityPub signing key")}
  finally{setBusy(false)}
 }
 async function discoverInstance(selectedDomain=instanceDomain){
  const domain=selectedDomain.trim().toLowerCase();if(!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain)){setError("Enter a valid instance domain, such as mastodon.social.");return;}setInstanceDomain(domain);setDiscovering(true);setError("");setMessage("");setDiscoveredInstance(null);
  try{const result=await api<{instance:DiscoveredInstance}>("/api/federation/instances?domain="+encodeURIComponent(domain));setDiscoveredInstance(result.instance);setMessage("Instance discovered. You can now follow people by their @name@"+result.instance.domain+" handle.");}
  catch(e){setError(e instanceof Error?e.message:"Could not discover that instance")}
  finally{setDiscovering(false)}
 }
 async function follow(){
  const value=actorUrl.trim();if(!value)return;setBusy(true);setError("");setMessage("");
  try{await api<{pending:boolean;actor:{name?:string;preferredUsername?:string}}>("/api/federation/follow",{method:"POST",body:JSON.stringify({actorUrl:value})});setActorUrl("");setMessage("Follow request sent. It will appear in your following feed after the remote server accepts it.");await refresh()}
  catch(e){setError(e instanceof Error?e.message:"Could not follow that remote account")}
  finally{setBusy(false)}
 }
 async function decide(actor:string,decision:"accept"|"reject"){
  setBusy(true);setError("");
  try{await api("/api/federation/follow-requests/respond",{method:"POST",body:JSON.stringify({actorUrl:actor,decision})});setRequests(v=>v.filter(x=>x.remote_actor_url!==actor));setMessage(decision==="accept"?"Remote follow accepted.":"Remote follow declined.")}
  catch(e){setError(e instanceof Error?e.message:"Could not update follow request")}
  finally{setBusy(false)}
 }
 async function interact(objectId:string,type:"Like"|"Announce",active:boolean){
  setBusy(true);setError("");setMessage("");
  try{await api("/api/federation/interactions",{method:active?"DELETE":"POST",body:JSON.stringify({objectId,type})});setPosts(v=>v.map(p=>p.object_id===objectId?{...p,...(type==="Like"?{liked:active?0:1,likes:Math.max(0,Number(p.likes||0)+(active?-1:1))}:{boosted:active?0:1})}:p));}
  catch(e){setError(e instanceof Error?e.message:"Could not update federated interaction")}
  finally{setBusy(false)}
 }
 async function block(actor:string){
  setBusy(true);setError("");
  try{await api("/api/federation/block",{method:"POST",body:JSON.stringify({actorUrl:actor})});setPosts(v=>v.filter(x=>x.actor_url!==actor&&x.boosted_by!==actor));setMessage("Remote account blocked and removed from your followed feed.")}
  catch(e){setError(e instanceof Error?e.message:"Could not block remote account")}
  finally{setBusy(false)}
 }
 if(!signedIn)return <div className="federation-panel"><h3>Fediverse connection</h3><p>Sign in to connect Testagram with Mastodon, Misskey and other ActivityPub platforms.</p></div>;
 return <section className="federation-panel">
  <div className="federation-heading"><div><span className="federation-kicker">YOUR OPEN SOCIAL GRAPH</span><h3>Fediverse · ActivityPub</h3><p>One identity across Testagram, Mastodon, Misskey and compatible networks.</p></div><button type="button" className="federation-refresh" onClick={()=>void refresh()} disabled={loading||busy}>{loading?"Refreshing…":"↻ Refresh status"}</button></div>
  {settings&&<div className="federation-overview" data-testid="federation-overview"><div className="federation-status-card"><span className="federation-status-icon">✦</span><div><small>IDENTITY STATUS</small><b>{settings.enabled?"Federation enabled":"Federation disabled"}</b><span>{settings.enabled?"Your public identity can be discovered by remote servers.":"Your profile is not currently discoverable through ActivityPub."}</span></div><i className={settings.enabled?"is-enabled":"is-disabled"}>{settings.enabled?"ACTIVE":"OFF"}</i></div><div className="federation-stat-card"><small>REMOTE POSTS</small><b>{posts.length}</b><span>In your following timeline</span></div><div className="federation-stat-card"><small>FOLLOW REQUESTS</small><b>{requests.length}</b><span>Awaiting your decision</span></div><div className="federation-stat-card"><small>SHARED POSTS</small><b>{publishedPosts.length}</b><span>Published from Blogger</span></div></div>}
  {error&&<p className="federation-error" role="alert">{error}</p>}{message&&<p className="federation-message" role="status">{message}</p>}
  {settings&&<>
   <label className="federation-toggle"><input type="checkbox" checked={settings.enabled} disabled={busy} onChange={e=>void save({enabled:e.target.checked})}/><span><b>Enable my federated identity</b><small>Let people discover and follow your public Testagram profile from Mastodon and other ActivityPub servers.</small></span></label>
   <label className="federation-toggle"><input type="checkbox" checked={settings.acceptFollowRequests} disabled={busy||!settings.enabled} onChange={e=>void save({acceptFollowRequests:e.target.checked})}/><span><b>Automatically accept follow requests</b><small>Turn this off to review incoming remote follow requests individually.</small></span></label>
   {settings.actorUrl&&<div className="federation-actor"><small>Your stable ActivityPub identity</small><code>{settings.actorUrl}</code><button type="button" onClick={()=>{void navigator.clipboard?.writeText(settings.actorUrl||"").then(()=>setMessage("Actor URL copied."))}}>Copy actor URL</button><small>Stable actor identifier. {settings.webfingerHandle ? "Share your WebFinger handle as @" + settings.webfingerHandle + "." : "Your WebFinger handle will appear after the federation Worker update is deployed."}</small></div>}
   {settings.enabled&&<div className="federation-key-rotation"><div><b>Signing key security</b><small>Rotate after a suspected key exposure. Your actor URL and follower relationships remain unchanged; remote servers receive an Update and can verify the previous key during a 30-day overlap.</small></div><button type="button" disabled={busy} onClick={()=>void rotateSigningKey()}>Rotate signing key</button></div>}
   <div className="federation-storage" data-testid="federation-media-policy"><div className="federation-storage-title"><span>MEDIA STORAGE POLICY</span><b>One canonical media home</b></div><div className="federation-storage-grid"><div><small>MEDIA FILES</small><b> Blogger-hosted</b><span>Images and videos authored on Testagram must resolve to Blogger media URLs.</span></div><div><small>FEDERATION DATA</small><b>Cloudflare D1</b><span>Actors, follows, activity IDs, delivery jobs and remote-media references only.</span></div><div><small>REMOTE ATTACHMENTS</small><b>ORIGIN-HOSTED MEDIA</b><span>Remote media is not loaded automatically for privacy. You choose when to request it from the originating server; that host may see your network address.</span></div></div><p>Cloudflare R2 and D1 are not media-binary destinations. Remote attachments remain on their originating servers and are shown as attributed references. They are not fetched or embedded until a member explicitly chooses to load or open them. Federation never copies, imports, caches or re-hosts remote media bytes.</p></div>
   {!settings.enabled&&<p className="federation-note">Federation is off by default. Enabling it does not publish your existing Blogger posts. You choose which posts to share.</p>}
  </>}
   <div className="federation-follow-form federation-instance-discovery"><h4>15 curated Fediverse instances + discovered peers</h4><p className="federation-instance-intro">Fediverse instance discovery starts with 15 curated worldwide suggestions. These are starting points, not a closed directory: you can also enter any public HTTPS domain exposing supported instance or NodeInfo metadata. Discovered peer domains are added as suggestions; Blueski checks them only when you select them.</p><form className="federation-instance-search" onSubmit={e=>{e.preventDefault();void discoverInstance()}}><input type="text" value={instanceDomain} onChange={e=>setInstanceDomain(e.target.value)} placeholder="Enter an instance domain, e.g. mastodon.social" aria-label="Fediverse instance domain" maxLength={253}/><button type="submit" aria-label="Discover a Fediverse instance" disabled={discovering||busy||!instanceDomain.trim()}>{discovering?"Checking…":"Discover instance"}</button></form><div className="federation-instance-grid" aria-label="Known and discovered federation instances">{instanceCandidates.map(item=><button type="button" key={item.domain} className={"federation-instance-choice"+(instanceDomain===item.domain?" selected":"")} disabled={discovering||busy} onClick={()=>void discoverInstance(item.domain)}><b>{item.domain}</b><span>{item.software} · {item.region}</span><small>{discoveredInstance?.domain===item.domain?(discoveredInstance.healthStatus==="reachable"?"Reachable now":"Metadata checked"):discovering&&instanceDomain===item.domain?"Checking…":"Check live status"}</small></button>)}</div><small>Peer discovery is bounded to 15 suggestions per checked instance. Peer domains are not recursively crawled, and no account is followed automatically. Reachability is a metadata check, not proof of full ActivityPub interoperability.</small>{discoveredInstance&&<article className="federation-instance-result"><div><b>{discoveredInstance.title}</b><small>{discoveredInstance.domain} · {discoveredInstance.software||"ActivityPub"} {discoveredInstance.version||""}</small>{discoveredInstance.description&&<p>{discoveredInstance.description}</p>}<small>{discoveredInstance.users===null?"":discoveredInstance.users.toLocaleString()+" users"}{discoveredInstance.activeMonth===null?"":" · "+discoveredInstance.activeMonth.toLocaleString()+" active this month"}{discoveredInstance.statuses===null?"":" · "+discoveredInstance.statuses.toLocaleString()+" posts"}</small></div>{discoveredInstance.peers.length>0&&<small>Select a peer above to check its public metadata. Blueski does not crawl peers automatically.</small>}</article>}</div>
  {settings?.enabled&&<>
   <div className="federation-publish-form"><h4>Share one of your Blogger posts</h4><form onSubmit={e=>{e.preventDefault();void publish()}}><input type="url" value={postKey} onChange={e=>setPostKey(e.target.value)} placeholder="Paste your published Blogger post URL" required/><button type="submit" disabled={busy||!postKey.trim()}>Share publicly</button></form><small>Only a live post owned by your connected Blogger account can be shared. Existing posts are never exported automatically. Images remain hosted by Blogger.</small></div>
   <div className="federation-published"><h4>Your shared Blogger posts</h4>{publishedPosts.length?publishedPosts.map(p=><article key={p.post_key}><button type="button" onClick={()=>onOpenPostByKey(p.canonical_url)}>Open post in Testagram</button><small>Shared {ago(p.published_at)}</small><button type="button" disabled={busy} onClick={()=>void syncPost(p.post_key)}>Sync latest edits</button><button type="button" className="federation-secondary" disabled={busy} onClick={()=>void unpublish(p.post_key)}>Withdraw from Fediverse</button></article>):<p className="federation-empty">You have not shared any Blogger posts yet.</p>}</div>
   <div className="federation-follow-form"><h4>Follow a remote account</h4><form onSubmit={e=>{e.preventDefault();void follow()}}><input type="text" value={actorUrl} onChange={e=>setActorUrl(e.target.value)} placeholder="@username@mastodon.social or profile URL" required/><button type="submit" disabled={busy||!actorUrl.trim()}>Follow</button></form><small>Paste an actor profile URL. The remote server controls whether your request is accepted.</small></div>
   <div className="federation-follow-requests"><h4>Incoming follow requests <span>{requests.length}</span></h4>{requests.length?requests.map(r=><article key={r.remote_actor_url}><div><b>{r.display_name||r.preferred_username||"Remote member"}</b><small>@{r.preferred_username}@{r.domain}</small></div><button type="button" disabled={busy} onClick={()=>void decide(r.remote_actor_url,"accept")}>Accept</button><button type="button" className="federation-secondary" disabled={busy} onClick={()=>void decide(r.remote_actor_url,"reject")}>Decline</button></article>):<p className="federation-empty">No pending remote follow requests.</p>}</div>
   <div className="federation-feed"><div className="federation-feed-heading"><div><span className="federation-kicker">YOUR REMOTE TIMELINE</span><h4>Following · Fediverse posts</h4></div><span>{posts.length} posts loaded</span></div>{posts.length?posts.map(p=><article className="federation-post" data-federation-object={p.object_id} key={p.kind==="boost"?p.object_id+":"+(p.boost_activity_id||p.boosted_by||"boost"):p.object_id+":post"}>{p.kind==="boost"&&<small>Boosted by {p.boosted_by||"a followed account"} · {ago(p.boosted_at||p.published_at)}</small>}<div className="federation-post-byline"><b>{p.display_name||p.preferred_username}</b><small>@{p.preferred_username}@{p.domain} · {ago(p.published_at)}</small></div><p>{p.content_text||"Shared a federated post."}</p>{p.in_reply_to&&<small>Reply to a conversation</small>}{p.attachments?.length>0&&<div className="federation-attachments">{p.attachments.map((attachment,index)=><div className="federation-attachment" key={attachment.url||String(index)}><FederatedRemoteAttachment attachment={attachment}/></div>)}</div>}{p.canonical_url&&<a href={p.canonical_url} target="_blank" rel="noreferrer">Open original post ↗</a>}<div className="federation-post-actions"><button type="button" disabled={busy} aria-pressed={!!p.liked} onClick={()=>void interact(p.object_id,"Like",!!p.liked)}>{p.liked?"Liked":"Like"} · {p.likes||0}</button><button type="button" disabled={busy} aria-pressed={!!p.boosted} onClick={()=>void interact(p.object_id,"Announce",!!p.boosted)}>{p.boosted?"Boosted":"Boost"}</button><button type="button" className="federation-secondary" disabled={busy} onClick={()=>void block(p.actor_url)}>Block remote account</button></div></article>):<div className="federation-empty-state"><span>✦</span><b>Your federated timeline starts here</b><p>Follow a Mastodon or other ActivityPub account. Its public posts will enter this timeline after the remote server accepts your follow and sends activities to Testagram.</p></div>}</div>
  </>}
 </section>;
}


/** A remote actor is presented as a federated identity, never as a local member row. */
export function FederatedLocalIdentityCard(){
 const [settings,setSettings]=React.useState<FederationSettings|null>(null);
 const [status,setStatus]=React.useState<"loading"|"ready"|"unavailable">("loading");
 React.useEffect(()=>{
  let active=true;
  api<FederationSettings>("/api/federation/settings").then(value=>{if(active){setSettings(value);setStatus("ready");}}).catch(()=>{if(active)setStatus("unavailable");});
  return ()=>{active=false;};
 },[]);
 const actorUrl=safeFederationHttpsUrl(settings?.actorUrl||"");
 const rawHandle=String(settings?.webfingerHandle||"").trim();
 const handle=rawHandle?(rawHandle.startsWith("@")?rawHandle:`@${rawHandle}`):"";
 const enabled=Boolean(settings?.enabled&&actorUrl&&handle);
 return <section className="federated-local-identity" aria-label="Your Fediverse identity">
  <div className="federated-local-identity__heading"><span>YOUR FEDIVERSE IDENTITY</span><b>{status==="loading"?"Checking identity":status==="unavailable"?"Status unavailable":enabled?"Discoverable":"Not enabled"}</b></div>
  {enabled?<><strong>{handle}</strong><p>People on Mastodon, Misskey, Pixelfed, Lemmy and PeerTube can find you with this address.</p><a href={actorUrl||undefined} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open ActivityPub profile</a></>:<p>{status==="unavailable"?"Your federation identity could not be loaded right now.":"Enable federation in Settings to publish a Blueski identity across the Fediverse."} Your own media remains on your Blogger blog.</p>}
  <small>Manage identity and follow-request settings in Settings → Federation.</small>
 </section>;
}

export function FederatedActorProfile({actorUrl,posts,signedIn,following,onFollow,onSignIn,timeAgo,onHashtag,onMention,onOpenActor,onLike,onReply,onRepost,onShare,saved,onSave}:{actorUrl:string;posts:FederatedDiscoveryPost[];signedIn:boolean;following:boolean;onFollow:()=>Promise<void>;onSignIn:()=>void;timeAgo:(value:string)=>string;onHashtag:(tag:string)=>void;onMention:(handle:string)=>void;onOpenActor:(actorUrl:string)=>void;onLike:(post:FederatedDiscoveryPost)=>void;onReply:(post:FederatedDiscoveryPost,content:string)=>Promise<void>;onRepost:(post:FederatedDiscoveryPost)=>void;onShare:(post:FederatedDiscoveryPost)=>void;saved:(post:FederatedDiscoveryPost)=>boolean;onSave:(post:FederatedDiscoveryPost)=>void}) {
 const [busy,setBusy]=React.useState(false);
 const [message,setMessage]=React.useState("");
 const [error,setError]=React.useState("");
 const [tab,setTab]=React.useState<"posts"|"media">("posts");
 const safeActorUrl=safeFederationHttpsUrl(actorUrl);
 const actorPosts=React.useMemo(()=>posts.filter(post=>post.actorUrl===actorUrl).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)),[posts,actorUrl]);
 const first=actorPosts[0];
 let domain="";
 try{if(safeActorUrl)domain=new URL(safeActorUrl).hostname.toLowerCase()}catch{}
 async function followActor(){
  if(!signedIn){onSignIn();return}
  setBusy(true);setError("");setMessage("");
  try{if(!safeActorUrl)throw new Error("Invalid remote actor URL");await onFollow();setMessage(following?"You are no longer following this remote creator.":"Your follow preference has been updated; the remote identity remains hosted at its originating instance.")}
  catch(e){setError(e instanceof Error?e.message:"Could not update the remote follow")}
  finally{setBusy(false)}
 }
 const visible=tab==="media"?actorPosts.filter(post=>post.attachments?.length):actorPosts;
 return <section className="directory-panel federated-actor-profile">
  <header className="federated-actor-hero">
   <div className="federated-actor-avatar">{first?.avatarUrl&&safeFederationHttpsUrl(first.avatarUrl)?<img src={safeFederationHttpsUrl(first.avatarUrl)} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span>{(first?.author||first?.handle||"@").slice(0,1).toUpperCase()}</span>}</div>
   <div className="federated-actor-identity"><span className="federation-kicker">REMOTE ACTIVITYPUB IDENTITY</span><h2>{first?.author||first?.handle||"Federated account"}</h2><p>{first?.handle||"Remote actor"}{domain?" · "+domain:""}</p><small>Canonical actor: <a href={safeActorUrl||"#"} target="_blank" rel="noopener noreferrer">{safeActorUrl||"Unavailable"}</a></small><p>This profile is hosted by its originating instance. Blueski displays attributed public activity without creating a local account or copying remote media.</p></div>
   <button type="button" className="member-follow" disabled={busy} aria-pressed={following} onClick={()=>void followActor()}>{busy?"Updating…":following?"Following · Unfollow":"＋ Follow on Fediverse"}</button>
  </header>
  {error&&<p role="alert" className="federation-error">{error}</p>}{message&&<p role="status" className="federation-message">{message}</p>}
  <div className="federated-actor-tabs" role="tablist" aria-label="Remote profile content"><button type="button" role="tab" aria-selected={tab==="posts"} className={tab==="posts"?"active":""} onClick={()=>setTab("posts")}>Posts</button><button type="button" role="tab" aria-selected={tab==="media"} className={tab==="media"?"active":""} onClick={()=>setTab("media")}>Media</button></div>
  {visible.length?visible.map(post=><FederatedDiscoveryCard key={post.url} post={post} timeAgo={timeAgo} onHashtag={onHashtag} onMention={onMention} onOpenActor={onOpenActor} onLike={()=>onLike(post)} onReply={content=>onReply(post,content)} onRepost={()=>onRepost(post)} onShare={()=>onShare(post)} saved={saved(post)} onSave={()=>onSave(post)}/>):<div className="federation-empty-state"><b>No cached public posts from this actor</b><p>Follow the actor or open the canonical profile on its home instance. Remote content will appear when the server delivers eligible activities.</p></div>}
  <button type="button" className="back-link" onClick={()=>window.history.back()}>← Back</button>
 </section>;
}

function actorDomain(value:string){const safe=safeFederationHttpsUrl(value);try{return safe?new URL(safe).hostname:"Remote instance"}catch{return "Remote instance"}}

export function FederatedWorldPulse({posts,onOpenActor}:{posts:FederatedDiscoveryPost[];onOpenActor:(actorUrl:string)=>void}) {
 const items=React.useMemo(()=>[...posts].sort((a,b)=>Date.parse(b.published)-Date.parse(a.published)).slice(0,3),[posts]);
 if(!items.length)return null;
 return <section className="federated-world-pulse" aria-label="Conversations from across the Fediverse">
  <header><div><span className="federation-kicker">ONE CONNECTED WORLD</span><h3>Across the Fediverse</h3><p>Public conversations from independent servers, alongside your current page.</p></div><a href="#/federation">Explore federation →</a></header>
  <div className="federated-world-pulse-grid">{items.map(post=><article key={post.url}><div className="federated-world-pulse-byline"><button type="button" disabled={!safeFederationHttpsUrl(post.actorUrl)} onClick={()=>{const actor=safeFederationHttpsUrl(post.actorUrl);if(actor)onOpenActor(actor)}}>{post.author||post.handle}</button><small>{post.handle}</small></div><p>{post.title.length>180?post.title.slice(0,177)+"…":post.title}</p><div><span>{actorDomain(post.actorUrl)}</span><a href={post.url} target="_blank" rel="noopener noreferrer">Original ↗</a></div></article>)}</div>
 </section>;
}
