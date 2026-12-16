import { BloggerMediaPicker, type BloggerConnectedBlog } from "./BloggerMediaPicker";
import type { BloggerMediaAsset } from "./media-upload-orchestrator";
type Props={apiBase:string;blogs:BloggerConnectedBlog[];ownerId:string;currentAvatarUrl:string;onSelect:(asset:BloggerMediaAsset)=>void};
export function ProfileAvatarUpload({apiBase,blogs,ownerId,currentAvatarUrl,onSelect}:Props){
 return <section className="profile-avatar-upload">
  <div className="profile-avatar-upload-head"><div><b>Profile photo</b><p>Choose a photo from your device. Testagram verifies that it belongs to your connected Blogger account before it can become your public avatar. Your current photo stays active until you save.</p></div></div>
  {currentAvatarUrl&&<div className="profile-avatar-upload-preview"><div className="profile-avatar-upload-circle"><img src={currentAvatarUrl} alt="Current selected profile photo"/></div><div><b>Current selected photo</b><small>Existing profile photo</small></div></div>}
  <BloggerMediaPicker apiBase={apiBase} blogs={blogs} ownerId={ownerId} purpose="Profile avatar" mediaType="image" onSelect={onSelect}/>
  <p className="profile-avatar-upload-footnote">Upload the photo to your own Blogger blog using the available Blogger image workflow, then let Testagram verify the saved Blogger media and ownership before saving your profile. A local preview or upload receipt alone never changes your public avatar.</p>
 </section>;
}
