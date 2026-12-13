import React from "react";

type Status = {connected:boolean;channelTitle?:string;channelId?:string;syncEnabled?:boolean;videosPublished?:number;lastSyncedAt?:string|null;lastError?:string|null};
export function YouTubeChannelSettings({apiBase}:{apiBase:string}){
 const [status,setStatus]=React.useState<Status|null>(null),[busy,setBusy]=React.useState(false),[message,setMessage]=React.useState(""),[error,setError]=React.useState("");
 const refresh=React.useCallback(async()=>{
  try{const response=await fetch(apiBase+"/api/youtube/status",{credentials:"include"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load YouTube connection");setStatus(data as Status)}
  catch(e){setError(e instanceof Error?e.message:"Could not load YouTube connection")}
 },[apiBase]);
 React.useEffect(()=>{void refresh()},[refresh]);
 async function sync(){
  setBusy(true);setError("");setMessage("");
  try{const response=await fetch(apiBase+"/api/youtube/sync",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:"{}"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not queue YouTube synchronization");setMessage(data.message||"Synchronization queued.");await refresh()}
  catch(e){setError(e instanceof Error?e.message:"Could not queue synchronization")}
  finally{setBusy(false)}
 }
 async function disconnect(){
  if(!window.confirm("Disconnect YouTube synchronization? Existing posts on your Blogger blog will remain published."))return;
  setBusy(true);setError("");setMessage("");
  try{const response=await fetch(apiBase+"/api/youtube/disconnect",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:"{}"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not disconnect YouTube");setMessage(data.message||"YouTube disconnected.");await refresh()}
  catch(e){setError(e instanceof Error?e.message:"Could not disconnect YouTube")}
  finally{setBusy(false)}
 }
 return <section className="page-create-form youtube-channel-settings" id="settings-youtube">
  <h3>YouTube channel synchronization</h3>
  <p>Connect your YouTube channel to publish eligible public videos as embeds on your own Blogger blog. Testagram indexes those Blogger posts in your unified feeds; video files stay on YouTube.</p>
  {!status?<small role="status">Loading YouTube connection…</small>:status.connected?<><b>{status.channelTitle||"Connected YouTube channel"}</b><small>{status.videosPublished||0} synchronized video posts · {status.syncEnabled?"Automatic synchronization enabled":"Synchronization paused"}</small>{status.lastSyncedAt&&<small>Last synchronization: {new Date(status.lastSyncedAt).toLocaleString()}</small>}{status.lastError&&<small role="status">Last sync issue: {status.lastError}</small>}<div className="settings-action-row"><button type="button" onClick={()=>void sync()} disabled={busy}>{busy?"Working…":"Synchronize now"}</button><button type="button" onClick={()=>void disconnect()} disabled={busy}>Disconnect YouTube</button></div></>:<button type="button" onClick={()=>{window.location.href=apiBase+"/auth/youtube/start"}}>Connect YouTube channel</button>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  <small>Only public, embeddable videos are synchronized. Existing video posts are not deleted when you disconnect. You can exclude videos by changing their YouTube visibility or embedding availability.</small>
 </section>;
}
