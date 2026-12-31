import React from "react";
import { prepareBloggerMediaUpload, verifyBloggerMediaUpload, type BloggerMediaAsset, type PreparedBloggerMediaUpload, type BloggerMediaUploadProgress } from "./media-upload-orchestrator";
import "./blogger-media-picker.css";

export type BloggerConnectedBlog = { blog_id:string; name:string; url?:string; role?:string };
type Props = {
  apiBase:string;
  blogs:BloggerConnectedBlog[];
  purpose:string;
  ownerId?:string;
  mediaType?:"image"|"video";
  onSelect:(asset:BloggerMediaAsset)=>void;
  disabled?:boolean;
  initialFile?:File|null;
};
type StoredPending = Omit<PreparedBloggerMediaUpload,"file"> & { purpose:string; ownerId:string };

const IMAGE_TYPES=new Set(["image/jpeg","image/png","image/gif","image/webp","image/avif"]);
const VIDEO_TYPES=new Set(["video/mp4","video/webm","video/ogg"]);

function isTrustedBloggerDraftUrl(value:string):boolean{
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&url.hostname==="www.blogger.com"&&url.pathname.startsWith("/blog/post/edit/");
  }catch{return false}
}


const PENDING_PREFIX="testagram:blogger-media-pending:v1:";

function pendingStorageKey(ownerId:string,blogId:string,purpose:string,mediaType:string){
  return PENDING_PREFIX+encodeURIComponent(JSON.stringify([ownerId,blogId,purpose,mediaType]));
}
function readPending(ownerId:string,blogId:string,purpose:string,mediaType:string):PreparedBloggerMediaUpload|null{
  if(!ownerId)return null;
  try{
    if(typeof localStorage==="undefined")return null;
    const raw=localStorage.getItem(pendingStorageKey(ownerId,blogId,purpose,mediaType));
    if(!raw)return null;
    const item=JSON.parse(raw) as StoredPending;
    if(item.ownerId!==ownerId||item.purpose!==purpose||item.blogId!==blogId||item.mediaType!==mediaType||
      !/^tg_[A-Za-z0-9_-]{24,64}$/.test(item.key)||!item.uploadId||
      (item.deliveryMode!=="mail2blogger"&&item.deliveryMode!=="blogger_editor"))return null;
    return item;
  }catch{return null}
}
function writePending(pending:PreparedBloggerMediaUpload,purpose:string,ownerId:string){
  if(!ownerId)return;
  try{
    if(typeof localStorage==="undefined")return;
    const {file,...safe}=pending;
    const record:StoredPending={...safe,purpose,ownerId};
    localStorage.setItem(pendingStorageKey(ownerId,pending.blogId,purpose,pending.mediaType),JSON.stringify(record));
  }catch{/* private browsing or storage quota: retain the in-memory pending job */}
}
function clearPending(pending:PreparedBloggerMediaUpload,purpose:string,ownerId:string){
  if(!ownerId)return;
  try{if(typeof localStorage!=="undefined")localStorage.removeItem(pendingStorageKey(ownerId,pending.blogId,purpose,pending.mediaType))}catch{}
}

export function BloggerMediaPicker({apiBase,blogs,purpose,ownerId="",mediaType="image",onSelect,disabled=false,initialFile=null}:Props){
  const inputRef=React.useRef<HTMLInputElement|null>(null);
  const autoVerifyKey=React.useRef("");
  const initialFileSeen=React.useRef<File|null>(null);
  const [file,setFile]=React.useState<File|null>(null);
  const [preview,setPreview]=React.useState("");
  const [blogId,setBlogId]=React.useState("");
  const [pending,setPending]=React.useState<PreparedBloggerMediaUpload|null>(null);
  const [busy,setBusy]=React.useState(false);
  const [message,setMessage]=React.useState("");
  const [progress,setProgress]=React.useState<BloggerMediaUploadProgress|null>(null);
  const eligibleBlogs=React.useMemo(()=>blogs.filter(blog=>/^\d{5,30}$/.test(String(blog.blog_id||""))),[blogs]);

  React.useEffect(()=>{
    if(!eligibleBlogs.length){setBlogId("");return}
    if(!eligibleBlogs.some(blog=>blog.blog_id===blogId))setBlogId(eligibleBlogs[0].blog_id);
  },[eligibleBlogs,blogId]);

  React.useEffect(()=>{
    if(!blogId){setPending(null);return}
    const stored=readPending(ownerId,blogId,purpose,mediaType);
    setPending(stored);
    setMessage(stored?(stored.deliveryMode==="mail2blogger"?"A previous image upload is being reconciled. Testagram will check Blogger before any retry.":"A previous Blogger video draft is ready to synchronize."):"");
    setProgress(null);
  },[ownerId,blogId,purpose,mediaType]);

  React.useEffect(()=>{
    if(!file){setPreview("");return}
    const url=URL.createObjectURL(file);setPreview(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);

  const choose=(next:File|null)=>{
    setMessage("");setProgress(null);
    if(!ownerId){setMessage("Sign in to Testagram before uploading media. Pending uploads are isolated to your account.");return;}
    if(pending)return;
    if(!next){setFile(null);if(inputRef.current)inputRef.current.value="";return}
    const allowed=mediaType==="image"?IMAGE_TYPES:VIDEO_TYPES;
    if(!allowed.has(next.type)){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage(mediaType==="image"?"Choose a JPEG, PNG, GIF, WebP or AVIF photo.":"Choose an MP4, WebM or Ogg video.");return}
    if(!Number.isSafeInteger(next.size)||next.size<1||(mediaType==="image"&&next.size>12*1024*1024)){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage(mediaType==="image"?"Choose a non-empty image up to 12 MB.":"Choose a non-empty video file.");return}
    setFile(next);
  };

  React.useEffect(()=>{
    if(!initialFile){initialFileSeen.current=null;return}
    if(initialFileSeen.current===initialFile||pending||disabled)return;
    initialFileSeen.current=initialFile;
    choose(initialFile);
  },[initialFile,pending,disabled,ownerId,mediaType]);

  const verify=async(target:PreparedBloggerMediaUpload)=>{
    if(disabled||!ownerId)return;
    setBusy(true);setMessage("");
    try{
      const asset=await verifyBloggerMediaUpload(apiBase,target,setProgress);
      if(asset.mime_type.split("/")[0]!==mediaType)throw new Error("The saved Blogger draft contains a different media type. Choose the correct "+mediaType+" asset.");
      onSelect(asset);setMessage("Verified Blogger-hosted "+mediaType+" selected for "+purpose+".");
      clearPending(target,purpose,ownerId);setPending(null);setFile(null);setProgress(null);
    }catch(error){
      const detail=error instanceof Error?error.message:"Blogger media verification failed";
      setMessage(detail);
      if(target.deliveryMode==="mail2blogger"&&/did not accept|published this email|not configured|authorization|required/i.test(detail)){
        clearPending(target,purpose,ownerId);setPending(null);
      }
    }finally{setBusy(false)}
  };

  React.useEffect(()=>{
    if(pending?.deliveryMode==="mail2blogger"&&autoVerifyKey.current!==pending.key){
      autoVerifyKey.current=pending.key;
      void verify(pending);
    }
  },[pending?.key]);

  const prepare=async()=>{
    if(!ownerId||!file||!blogId||busy||disabled||pending)return;
    setBusy(true);setMessage("");
    try{
      const result=await prepareBloggerMediaUpload({apiBase,blogId,file,altText:"Testagram "+purpose,onProgress:setProgress});
      writePending(result,purpose,ownerId);
      setPending(result);
      if(result.deliveryMode==="mail2blogger"){
        setMessage("Image sent through Blogger's official email-post feature. Waiting for Blogger to save and verify the draft…");
      }else if(result.indexingStatus==="pending"){
        setMessage("Your media draft and upload manifest are saved in your own Blogger blog. Testagram's D1 upload-job index is waiting for daily write capacity. Continue in Blogger, do not create another upload, and retry verification after capacity renews.");
      }else{
        setMessage((result.mediaType === "image" ? "Image" : "Video") + " draft prepared. No media bytes have been uploaded yet. Add the selected file with Blogger's Insert " + result.mediaType + " control, save the draft, then verify it here.");
      }
    }catch(error){setMessage(error instanceof Error?error.message:"Blogger media upload could not be prepared")}
    finally{setBusy(false);if(inputRef.current)inputRef.current.value=""}
  };

  return <section className="blogger-media-picker" aria-busy={busy}>
    <div className="blogger-media-picker-head"><div><b>{purpose}</b><small>Select a {mediaType} from your device. Blogger remains the permanent media host.</small></div><button type="button" onClick={()=>inputRef.current?.click()} disabled={busy||disabled||!ownerId||!!pending||!eligibleBlogs.length}>Choose {mediaType}</button></div>
    <input ref={inputRef} type="file" disabled={!ownerId||disabled} accept={mediaType==="image"?"image/jpeg,image/png,image/gif,image/webp,image/avif":"video/mp4,video/webm,video/ogg"} hidden onChange={event=>choose(event.currentTarget.files?.[0]||null)} aria-label={"Choose "+mediaType+" from your device"}/>
    {eligibleBlogs.length>0?<label className="blogger-media-picker-blog">Blogger destination<select value={blogId} onChange={event=>{setBlogId(event.target.value);setMessage("");setProgress(null)}} disabled={busy||disabled||!!pending}>{eligibleBlogs.map(blog=><option key={blog.blog_id} value={blog.blog_id}>{blog.name||"Connected Blogger blog"}</option>)}</select></label>:<p className="blogger-media-picker-note">Connect a Blogger blog in Settings before adding media.</p>}
    {file&&<div className="blogger-media-picker-preview">{mediaType==="image"?<img src={preview} alt={"Local preview for "+purpose}/>:<video src={preview} controls playsInline preload="metadata"/>}<div><b>{file.name}</b><small>{pending?.deliveryMode==="mail2blogger"?"Sent to Blogger · awaiting provider verification":"Local preview only — not uploaded"} · {(file.size/1024/1024).toFixed(2)} MB</small><button type="button" onClick={()=>choose(null)} disabled={busy||!!pending}>Remove selection</button></div></div>}
    {file&&!pending&&<button type="button" className="blogger-media-picker-primary" onClick={()=>void prepare()} disabled={busy||disabled||!ownerId||!blogId}>{busy?(mediaType==="image"?"Uploading and verifying…":"Preparing Blogger draft…"):(mediaType==="image"?"Upload image to Blogger":"Prepare Blogger video draft")}</button>}
    {pending&&pending.deliveryMode==="mail2blogger"&&<div className="blogger-media-picker-steps"><b>Image sent · Blogger verification pending</b><p>Testagram is reconciling the unique upload marker against your Blogger drafts. Do not send the same image again while this upload is pending.</p><button type="button" className="blogger-media-picker-primary" onClick={()=>void verify(pending)} disabled={busy||disabled}>{busy?"Checking Blogger…":"Check upload status"}</button></div>}
    {pending&&pending.deliveryMode==="blogger_editor"&&<div className="blogger-media-picker-steps"><b>{pending.mediaType === "image" ? "Image" : "Video"} draft prepared · not uploaded</b><p>Draft ID: <strong>{pending.postId}</strong></p><p>Open Blogger separately in its app or website. Use the exact draft link below instead of searching by ID.</p>{isTrustedBloggerDraftUrl(pending.editUrl)&&<a className="blogger-media-picker-primary" href={pending.editUrl} target="_blank" rel="noopener noreferrer">Open exact Blogger draft</a>}<ol><li>Open the exact draft in Blogger's web editor.</li><li>Use Blogger's Insert {pending.mediaType} control to add the selected local file.</li><li>Save the draft, return here and verify the media.</li></ol><button type="button" className="blogger-media-picker-primary" onClick={()=>void verify(pending)} disabled={busy||disabled}>{busy?"Verifying Blogger media…":"Verify and select "+pending.mediaType}</button></div>}
    {busy&&progress&&<div className="blogger-media-picker-progress" role="status" aria-live="polite"><p className="blogger-media-picker-status">{progress.message}</p>{progress.phase==="uploading"&&<><progress max={100} value={progress.percent??0} aria-label="Photo upload progress"/><small>{progress.percent??0}% transferred · Blogger verification follows</small></>}</div>}
    {message&&<p className="blogger-media-picker-status" role="status">{message}</p>}
    <small className="blogger-media-picker-footnote">A local preview or Gmail delivery receipt is not a stored asset. Testagram attaches media only after Blogger synchronization, ownership checks and provider verification succeed. Small JPEG/PNG/GIF photos up to 3 MB use the member-authorized email-post route when configured. Larger photos and WebP/AVIF photos use Blogger's Insert image editor; videos use Blogger's Insert video editor. Testagram verifies the saved Blogger media before attaching it.</small>
  </section>;
}
