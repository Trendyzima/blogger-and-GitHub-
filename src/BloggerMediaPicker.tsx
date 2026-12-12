import React from "react";
import { prepareBloggerMediaUpload, verifyBloggerMediaUpload, type BloggerMediaAsset, type PreparedBloggerMediaUpload, type BloggerMediaUploadProgress } from "./media-upload-orchestrator";
import "./blogger-media-picker.css";

export type BloggerConnectedBlog = { blog_id:string; name:string; url?:string; role?:string };
type Props = {
  apiBase:string;
  blogs:BloggerConnectedBlog[];
  purpose:string;
  mediaType?:"image"|"video";
  onSelect:(asset:BloggerMediaAsset)=>void;
  disabled?:boolean;
};

const IMAGE_TYPES=new Set(["image/jpeg","image/png","image/gif","image/webp","image/avif"]);
const VIDEO_TYPES=new Set(["video/mp4","video/webm","video/ogg"]);

export function BloggerMediaPicker({apiBase,blogs,purpose,mediaType="image",onSelect,disabled=false}:Props){
  const inputRef=React.useRef<HTMLInputElement|null>(null);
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
    if(!file){setPreview("");return}
    const url=URL.createObjectURL(file);setPreview(url);
    return()=>URL.revokeObjectURL(url);
  },[file]);

  const choose=(next:File|null)=>{
    setMessage("");setProgress(null);setPending(null);
    if(!next){setFile(null);if(inputRef.current)inputRef.current.value="";return}
    const allowed=mediaType==="image"?IMAGE_TYPES:VIDEO_TYPES;
    const limit=mediaType==="image"?15*1024*1024:25*1024*1024;
    if(!allowed.has(next.type)){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage(mediaType==="image"?"Choose a JPEG, PNG, GIF, WebP or AVIF photo.":"Choose an MP4, WebM or Ogg video.");return}
    if(!Number.isSafeInteger(next.size)||next.size<1||next.size>limit){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage(mediaType==="image"?"Choose a non-empty image up to 15 MB.":"Choose a non-empty video up to 25 MB.");return}
    setFile(next);
  };

  const prepare=async()=>{
    if(!file||!blogId||busy||disabled)return;
    setBusy(true);setMessage("");
    try{
      const result=await prepareBloggerMediaUpload({apiBase,blogId,file,altText:"Testagram "+purpose,onProgress:setProgress});
      setPending(result);
      setMessage("Draft prepared. No file has been uploaded yet. Add the original file in Blogger, save the draft, then verify it here.");
    }catch(error){setMessage(error instanceof Error?error.message:"Blogger media draft could not be prepared")}
    finally{setBusy(false);if(inputRef.current)inputRef.current.value=""}
  };

  const verify=async()=>{
    if(!pending||busy||disabled)return;
    setBusy(true);setMessage("");
    try{
      const asset=await verifyBloggerMediaUpload(apiBase,pending,setProgress);
      if(asset.mime_type.split("/")[0]!==mediaType)throw new Error("The saved Blogger draft contains a different media type. Choose the correct "+mediaType+" asset.");
      onSelect(asset);setMessage("Verified Blogger-hosted "+mediaType+" selected for "+purpose+".");
      setPending(null);setFile(null);setProgress(null);
    }catch(error){setMessage(error instanceof Error?error.message:"Blogger media verification failed")}
    finally{setBusy(false)}
  };

  return <section className="blogger-media-picker" aria-busy={busy}>
    <div className="blogger-media-picker-head"><div><b>{purpose}</b><small>Select a {mediaType} from your device. Blogger remains the permanent media host.</small></div><button type="button" onClick={()=>inputRef.current?.click()} disabled={busy||disabled||!!pending||!eligibleBlogs.length}>Choose {mediaType}</button></div>
    <input ref={inputRef} type="file" accept={mediaType==="image"?"image/jpeg,image/png,image/gif,image/webp,image/avif":"video/mp4,video/webm,video/ogg"} hidden onChange={event=>choose(event.currentTarget.files?.[0]||null)} aria-label={"Choose "+mediaType+" from your device"}/>
    {eligibleBlogs.length>0?<label className="blogger-media-picker-blog">Blogger destination<select value={blogId} onChange={event=>{setBlogId(event.target.value);setPending(null);setMessage("");setProgress(null)}} disabled={busy||disabled||!!pending}>{eligibleBlogs.map(blog=><option key={blog.blog_id} value={blog.blog_id}>{blog.name||"Connected Blogger blog"}</option>)}</select></label>:<p className="blogger-media-picker-note">Connect a Blogger blog in Settings before adding media.</p>}
    {file&&<div className="blogger-media-picker-preview">{mediaType==="image"?<img src={preview} alt={"Local preview for "+purpose}/>:<video src={preview} controls playsInline preload="metadata"/>}<div><b>{file.name}</b><small>Local preview only — not uploaded · {(file.size/1024/1024).toFixed(2)} MB</small><button type="button" onClick={()=>choose(null)} disabled={busy}>Remove selection</button></div></div>}
    {file&&!pending&&<button type="button" className="blogger-media-picker-primary" onClick={()=>void prepare()} disabled={busy||disabled||!blogId}>{busy?"Preparing Blogger draft…":"Prepare Blogger draft"}</button>}
    {pending&&<div className="blogger-media-picker-steps"><b>Draft prepared · not uploaded</b><p>Draft ID: <strong>{pending.postId}</strong></p><ol>{mediaType==="image"?<><li>Open Blogger separately and find this draft ID.</li><li>Use Blogger's web editor to insert the image, or the official Android app to add an existing photo.</li></>:<><li>Open Blogger's web editor and find this draft ID.</li><li>Use Blogger's Insert video control to add the video.</li></>}<li>Save the Blogger draft, return here and verify the media.</li></ol><button type="button" className="blogger-media-picker-primary" onClick={()=>void verify()} disabled={busy||disabled}>{busy?"Verifying Blogger media…":"Verify and select media"}</button></div>}
    {busy&&progress&&<p className="blogger-media-picker-status" role="status">{progress.message}</p>}
    {message&&<p className="blogger-media-picker-status" role="status">{message}</p>}
    <small className="blogger-media-picker-footnote">A local preview or prepared draft is not a stored asset. Testagram attaches media only after Blogger synchronization, ownership checks and media verification succeed.</small>
  </section>;
}
