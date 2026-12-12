import { BloggerMediaPicker, type BloggerConnectedBlog } from "./BloggerMediaPicker";
import type { BloggerMediaAsset } from "./media-upload-orchestrator";
type Props={apiBase:string;blogs:BloggerConnectedBlog[];currentAvatarUrl:string;onSelect:(asset:BloggerMediaAsset)=>void};
export function ProfileAvatarUpload({apiBase,blogs,currentAvatarUrl,onSelect}:Props){
 return <section className="profile-avatar-upload">
  <div className="profile-avatar-upload-head"><div><b>Profile photo</b><p>Choose a photo from your phone gallery or computer. Your existing profile photo remains active until you save your changes.</p></div></div>
  {currentAvatarUrl&&<div className="profile-avatar-upload-preview"><div className="profile-avatar-upload-circle"><img src={currentAvatarUrl} alt="Current selected profile photo"/></div><div><b>Current selected photo</b><small>Existing profile photo</small></div></div>}
  <BloggerMediaPicker apiBase={apiBase} blogs={blogs} purpose="Profile avatar" mediaType="image" onSelect={onSelect}/>
  <p className="profile-avatar-upload-footnote">Testagram uses the same Blogger media workflow as profile covers, posts, replies, the media library, Marketplace and Pages. Blogger performs native file ingestion; Testagram verifies ownership and the final Blogger-hosted media before selecting it.</p>
 </section>;
}
