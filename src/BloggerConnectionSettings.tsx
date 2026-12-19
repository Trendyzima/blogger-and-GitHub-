import React from "react";
import "./blogger-connection-settings.css";

type ConnectedBlog={blog_id:string;name:string;url?:string;role?:string};
type BloggerStatus={status:"authorization_required"|"connected"|"blogger_setup_required"|"discovery_error"|"discovering";last_error_code?:string|null;googleEmail?:string|null};

const errorCopy:Record<string,string>={
  blogger_account_already_linked:"A Blogger account is already linked to this Testagram profile. The existing connection remains active.",
  google_account_mismatch:"The saved Blogger authorization needs a fresh identity check. Reconnect the Google account that owns your blogs; it can be different from your Testagram sign-in.",
  blogger_scope_missing:"Google did not grant Blogger access. Please reconnect and approve the Blogger permission.",
  refresh_token_missing:"Google did not provide durable offline access. Please retry and approve the requested Blogger access.",
  google_account_invalid:"Google could not verify the selected Blogger account. Please try again.",
  google_identity_reverification_failed:"Testagram could not re-verify the saved Blogger authorization. Reconnect the Google account that owns your Blogger blogs.",
  legacy_identity_reverified_refresh_pending:"Google verified the Blogger account. Testagram is refreshing its blog list; check again shortly.",
  token_exchange_failed:"Google could not complete authorization. Please try again.",
};

export function BloggerConnectionSettings({apiBase,status,blogs,onRefresh}:{apiBase:string;status:BloggerStatus;blogs:ConnectedBlog[];onRefresh:()=>Promise<void>}){
 const [busy,setBusy]=React.useState(false),[message,setMessage]=React.useState("");
 const refresh=async()=>{if(busy)return;setBusy(true);setMessage("");try{await onRefresh();setMessage("Your Blogger blog list is up to date.")}catch(error){setMessage(error instanceof Error?error.message:"Blogger could not be refreshed. Please try again.")}finally{setBusy(false)}};
 const diagnostic=status.last_error_code||"";
 const diagnosticCopy=diagnostic.startsWith("Invalid redirect value")?"Blogger connection handling has been updated. Retry discovery; reconnect Google authorization if the issue continues.":diagnostic;
 const connected=status.status==="connected"&&blogs.length>0;
 return <section id="settings-blogger-connection" className="page-create-form blogger-connection-settings" aria-labelledby="blogger-connection-title">
  <div className="blogger-connection-heading"><span className="blogger-connection-mark" aria-hidden="true">B</span><div><h3 id="blogger-connection-title">Blogger integration (optional)</h3><p>Testagram works without Blogger. Connect the Google account that owns your blogs when you want to discover, import or publish through them. It can be different from your Testagram sign-in.</p></div></div>
  <div className={"blogger-connection-status "+(connected?"is-connected":"")} role="status">
   <b>{connected?"Blogger is connected":status.status==="discovering"?"Checking your Blogger blogs…":status.status==="blogger_setup_required"?"No Blogger blogs connected · optional":status.status==="discovery_error"?"Blogger needs attention":"Blogger is not connected"}</b>
   {status.googleEmail&&<span>Google account: {status.googleEmail}</span>}
   {connected&&<span>{blogs.length} {blogs.length===1?"blog":"blogs"} available to Testagram</span>}
  </div>
  {errorCopy[status.last_error_code||""]&&<p className="blogger-connection-message" role="alert">{errorCopy[status.last_error_code||""]}</p>}
  {status.last_error_code&&!errorCopy[status.last_error_code]&&<p className="blogger-connection-message" role="status">{diagnosticCopy.startsWith("Invalid redirect value")?diagnosticCopy:"Google/Blogger diagnostic: "+diagnosticCopy}</p>}
  {connected?<><ul className="blogger-connected-list">{blogs.map(blog=><li key={blog.blog_id}><a href={blog.url||"https://www.blogger.com/"} target="_blank" rel="noopener noreferrer">{blog.name||"My Blogger blog"}</a><small>{blog.role||"author"}</small></li>)}</ul><button type="button" className="settings-action" onClick={()=>void refresh()} disabled={busy}>{busy?"Checking…":"Refresh my Blogger blogs"}</button></>
  :status.status==="discovering"?<><p>Testagram is checking the connected Google account for every Blogger blog where you have publishing access. You do not need to create another blog.</p><button type="button" className="settings-action" onClick={()=>void refresh()} disabled={busy}>{busy?"Checking…":"Check again"}</button></>
  :status.status==="blogger_setup_required"?<><p>Testagram checked the connected Google account and found no Blogger blogs where it has publishing access. If you already own blogs, reconnect the Google account that owns them; it can be different from your Testagram sign-in. If you do not yet have a blog, open Blogger to confirm and create one only after checking that no existing blog belongs to you. Blogger remains optional.</p><button type="button" className="settings-action" onClick={()=>void refresh()} disabled={busy}>{busy?"Checking…":"Check my existing Blogger blogs"}</button><a className="blogger-connection-link" href={apiBase+"/auth/blogger/start"}>Reconnect the Google account that owns my existing blogs</a><a className="blogger-connection-link" href="https://www.blogger.com/" target="_blank" rel="noopener noreferrer">Check Blogger for existing blogs</a><small>Do not create another blog if you already own one. Confirm the connected Google account and its existing blogs first.</small></>
  :status.status==="discovery_error"?<><p>Testagram could not retrieve your blog list. Your existing posts are not changed.</p><button type="button" className="settings-action" onClick={()=>void refresh()} disabled={busy}>{busy?"Retrying…":"Retry Blogger connection"}</button><a className="blogger-connection-link" href={apiBase+"/auth/blogger/start"}>Reconnect Google authorization</a></>
  :<><ol className="blogger-connection-steps"><li>Choose the Google account that owns the Blogger blogs you want to connect. It can be different from your Testagram sign-in.</li><li>Approve Blogger access on Google's secure consent page.</li><li>Testagram finds your blogs automatically. Choose your publishing blog when you create a post.</li></ol><a className="settings-action" href={apiBase+"/auth/blogger/start"}>Continue with Google to connect Blogger</a></>}
  {message&&<p className="blogger-connection-message" role="status">{message}</p>}
  <small className="blogger-connection-footnote">Testagram never asks for your Google password. Your authorization is encrypted and tied to your Testagram account. It will not publish through a shared Testagram blog.</small>
 </section>;
}
