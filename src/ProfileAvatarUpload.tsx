import React from "react";
import { uploadBloggerMedia, type BloggerMediaProgress } from "./media-upload-orchestrator";
type ConnectedBlog={blog_id:string;name:string;url:string;role:string};
type Props={apiBase:string;blogs:ConnectedBlog[];currentAvatarUrl:string;onSelect:(url:string)=>void};
const IMAGE_TYPES=new Set(["image/jpeg","image/png","image/gif","image/webp","image/avif"]);
const MAX_IMAGE_BYTES=15*1024*1024;
export function ProfileAvatarUpload({apiBase,blogs,currentAvatarUrl,onSelect}:Props){
 const inputRef=React.useRef<HTMLInputElement|null>(null);
 const [file,setFile]=React.useState<File|null>(null),[previewUrl,setPreviewUrl]=React.useState(""),[blogId,setBlogId]=React.useState(""),[busy,setBusy]=React.useState(false),[message,setMessage]=React.useState(""),[progress,setProgress]=React.useState<BloggerMediaProgress|null>(null);
 const imageBlogs=blogs.filter(blog=>/^\d{5,30}$/.test(String(blog.blog_id||"")));
 React.useEffect(()=>{if(!imageBlogs.length){setBlogId("");return}if(!imageBlogs.some(blog=>blog.blog_id===blogId))setBlogId(imageBlogs[0].blog_id)},[imageBlogs,blogId]);
 React.useEffect(()=>{if(!file){setPreviewUrl("");return}const url=URL.createObjectURL(file);setPreviewUrl(url);return()=>URL.revokeObjectURL(url)},[file]);
 const chooseFile=(next:File|null)=>{setMessage("");setProgress(null);if(!next){setFile(null);return}if(!IMAGE_TYPES.has(next.type)){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage("Choose a JPEG, PNG, GIF, WebP or AVIF image. HEIC photos must first be exported as JPEG.");return}if(next.size<1||next.size>MAX_IMAGE_BYTES){setFile(null);if(inputRef.current)inputRef.current.value="";setMessage("Profile photos must be between 1 byte and 15 MB.");return}setFile(next)};
 const upload=async()=>{if(!file||!blogId||busy)return;setBusy(true);setMessage("Uploading directly from this device to Blogger…");try{const asset=await uploadBloggerMedia({apiBase,blogId,file,altText:"Testagram profile avatar",onProgress:setProgress});if(!asset.mime_type.startsWith("image/")||!/^https:\/\//i.test(asset.media_url))throw new Error("Blogger returned an invalid profile image reference.");onSelect(asset.media_url);setMessage("Blogger upload verified. Your new photo is selected; save your profile to publish it.");setFile(null);setProgress(null)}catch(error){setMessage(error instanceof Error?error.message:"The Blogger image upload could not be completed")}finally{setBusy(false)}};
 return <section className="profile-avatar-upload" aria-busy={busy}>
  <div className="profile-avatar-upload-head"><div><b>Upload from your device</b><p>Select a photo from your phone gallery or computer. JPEG, PNG, GIF, WebP and AVIF · up to 15 MB.</p></div><button type="button" onClick={()=>inputRef.current?.click()} disabled={busy}>Choose photo</button></div>
  <input ref={inputRef} className="profile-avatar-file-input" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif" onChange={event=>chooseFile(event.currentTarget.files?.[0]||null)} aria-label="Choose a profile photo from your device"/>
  {(previewUrl||currentAvatarUrl)&&<div className="profile-avatar-upload-preview"><div className="profile-avatar-upload-circle">{previewUrl?<img src={previewUrl} alt="Local profile photo preview"/>:<img src={currentAvatarUrl} alt="Current profile photo"/>}</div><div><b>{file?file.name:"Current profile photo"}</b><small>{file?(file.size/1024/1024).toFixed(2)+" MB · local preview":"Current saved avatar"}</small>{file&&<button type="button" className="profile-asset-reset" onClick={()=>chooseFile(null)} disabled={busy}>Remove selection</button>}</div></div>}
  {imageBlogs.length>0&&<label className="profile-avatar-blog-select">Store this photo in your connected Blogger blog<select value={blogId} onChange={event=>{setBlogId(event.target.value);setMessage("");setProgress(null)}} disabled={busy}>{imageBlogs.map(blog=><option key={blog.blog_id} value={blog.blog_id}>{blog.name||"Connected Blogger blog"} · {blog.blog_id}</option>)}</select></label>}
  {!imageBlogs.length&&<p className="profile-avatar-upload-note">Connect a Blogger blog in Settings → Blogger before uploading a profile photo. Blogger remains the permanent media host.</p>}
  {file&&<button type="button" className="profile-avatar-primary" onClick={()=>void upload()} disabled={busy||!imageBlogs.length}>{busy?"Uploading to Blogger…":"Upload photo to Blogger →"}</button>}
  {busy&&progress&&<div className="profile-avatar-upload-progress" role="status"><div><span>{progress.phase==="uploading"?"Sending to Blogger":"Verifying Blogger storage"}</span><span>{progress.percent}%</span></div><progress max="100" value={progress.percent}/></div>}
  {message&&<p className="profile-avatar-upload-message" role="status">{message}</p>}
  <p className="profile-avatar-upload-footnote">The original file streams from your device through Testagram to Blogger. Testagram keeps only ownership, upload state and the verified Blogger media URL. The previous avatar remains active until you save your profile.</p>
 </section>;
}
