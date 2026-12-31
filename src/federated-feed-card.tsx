import * as React from "react";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { RichText } from "./social-rich-text";
import { UnifiedVideoPlayer } from "./unified-video-player";
import { safeFederatedMediaUrl, safeBloggerMediaUrl as safeBloggerMediaOriginUrl } from "./federation-media-url";

type Props = {
  post: FederatedDiscoveryPost;
  timeAgo: (value: string) => string;
  onHashtag: (tag: string) => void;
  onMention: (handle: string) => void;
  onOpenActor: (actorUrl: string) => void;
  feedReason?: string[];
  onLike: () => void;
  onReply: (content: string) => Promise<void>;
  onRepost: () => void;
  onShare: () => void;
  saved: boolean;
  onSave: () => void;
};

function safeHttpsUrl(value: string): string {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    const privateHost = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.startsWith("[");
    return parsed.protocol === "https:" && !parsed.username && !parsed.password &&
      (!parsed.port || parsed.port === "443") && !privateHost ? parsed.href : "";
  } catch {
    return "";
  }
}

function isNativeBloggerVideoUrl(value:string):boolean {
  try {
    const url=new URL(value);
    return url.protocol==="https:" && url.hostname.toLowerCase()==="www.blogger.com" &&
      url.pathname==="/video.g" && (url.searchParams.get("token")||"").length>=8;
  } catch { return false; }
}
export function safeBloggerMediaUrl(value:string):string {
  return safeBloggerMediaOriginUrl(value);
}

type FederatedAttachment = {type?:string;mediaType?:string;name?:string;url:string;storage?:string};
export function FederatedRemoteAttachment({attachment}:{attachment:FederatedAttachment}) {
  const [loaded,setLoaded]=React.useState(false);
  const remoteVideoRef=React.useRef<HTMLVideoElement|null>(null);
  const [remoteVideoActive,setRemoteVideoActive]=React.useState(false);
  const bloggerUrl=attachment.storage==="blogger" ? safeBloggerMediaUrl(attachment.url) : "";
  const item={...attachment,url:bloggerUrl || safeFederatedMediaUrl(attachment.url)};
  const mediaType=String(item.mediaType||"").toLowerCase().split(";",1)[0].trim();
  const kind=item.type==="Image"||mediaType.startsWith("image/")?"image"
    :mediaType.startsWith("video/")?"video"
    :mediaType.startsWith("audio/")?"audio":"link";
  React.useEffect(()=>{
    const node=remoteVideoRef.current;
    if(!node||!loaded||kind!=="video"||bloggerUrl){setRemoteVideoActive(false);return}
    let visible=false;const sync=()=>{const active=visible&&document.visibilityState==="visible";setRemoteVideoActive(active);if(active){node.muted=true;node.defaultMuted=true;node.playsInline=true;void node.play().catch(()=>{})}else node.pause()};
    if(typeof IntersectionObserver!=="undefined"){const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.target===node){visible=entry.isIntersecting&&entry.intersectionRatio>=0.5;sync()}},{threshold:[0,0.5,1]});observer.observe(node);const onVisibility=()=>sync();document.addEventListener("visibilitychange",onVisibility);return()=>{observer.disconnect();document.removeEventListener("visibilitychange",onVisibility);node.pause()}}
    const measure=()=>{const rect=node.getBoundingClientRect();visible=rect.bottom>0&&rect.top<window.innerHeight&&Math.max(0,Math.min(rect.bottom,window.innerHeight)-Math.max(rect.top,0))/Math.max(1,Math.min(rect.height,window.innerHeight))>=0.5;sync()};measure();window.addEventListener("scroll",measure,{passive:true});window.addEventListener("resize",measure);document.addEventListener("visibilitychange",measure);return()=>{window.removeEventListener("scroll",measure);window.removeEventListener("resize",measure);document.removeEventListener("visibilitychange",measure);node.pause()};
  },[loaded,kind,bloggerUrl,item.url]);
  if(!item.url)return <small>Remote attachment unavailable.</small>;
  if(bloggerUrl&&kind==="image")return <a href={item.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={item.name||"Open verified Blogger image"}><img src={item.url} alt={item.name||"Verified Blogger-hosted image"} loading="lazy" referrerPolicy="no-referrer"/></a>;
  if(bloggerUrl&&kind==="video"&&isNativeBloggerVideoUrl(item.url))return <iframe src={item.url} title={item.name||"Verified Blogger video"} loading="lazy" referrerPolicy="no-referrer" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen/>;
  if(bloggerUrl&&kind==="video")return <video src={item.url} controls playsInline preload="metadata" aria-label={item.name||"Verified Blogger video"}/>;
  if(bloggerUrl&&kind==="audio")return <audio src={item.url} controls preload="none" aria-label={item.name||"Verified Blogger audio"}/>;
  if(!bloggerUrl&&["image","video","audio"].includes(kind)&&!loaded)return <div className="federated-remote-media-consent"><button type="button" className="federated-remote-media-link" onClick={()=>setLoaded(true)}>Load remote {kind}</button><a href={item.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original ↗</a><small>Remote media is not loaded automatically for privacy. Loading requests it directly from the originating server; that host may see your network address. Blueski does not import, proxy, cache or re-host these bytes.</small></div>;
  if(!bloggerUrl&&kind==="image")return <img src={item.url} alt={item.name||"Remote federated image"} loading="lazy" referrerPolicy="no-referrer"/>;
  if(!bloggerUrl&&kind==="video")return <video ref={remoteVideoRef} src={item.url} controls playsInline muted autoPlay={remoteVideoActive} preload="metadata" aria-label={item.name||"Remote federated video"} ref={node=>{remoteVideoRef.current=node;if(node)node.setAttribute("referrerpolicy","no-referrer")}}/>;
  if(!bloggerUrl&&kind==="audio")return <audio src={item.url} controls preload="none" ref={node=>{if(node)node.setAttribute("referrerpolicy","no-referrer")}} aria-label={item.name||"Remote federated audio"}/>;
  return <a className="federated-remote-media-link" href={item.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original attachment ↗</a>;
}

export function FederatedDiscoveryCard({ post, timeAgo, onHashtag, onMention, onOpenActor, feedReason, onLike, onReply, onRepost, onShare, saved, onSave }: Props) {
  const [replyOpen,setReplyOpen]=React.useState(false);
  const [replyText,setReplyText]=React.useState("");
  const [replyBusy,setReplyBusy]=React.useState(false);
  const [replyError,setReplyError]=React.useState("");
  const postUrl = safeHttpsUrl(post.url);
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const avatarUrl = post.avatarStorage === "blogger" ? safeBloggerMediaUrl(post.avatarUrl || "") : "";
  const title = post.title.trim();
  const preview = title.length > 360 ? title.slice(0, 357) + "…" : title;
  const attachments = (post.attachments || []).slice(0, 20);
  if (!postUrl || !actorUrl) return null;

  return (
    <article className="post-card federated-post-card" data-testagram-source="federation" data-testagram-post={post.url}>
      <div className="post-top">
        {avatarUrl
          ? <img className="post-avatar federated-post-avatar" src={avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>
          : <span className="post-avatar federated-post-avatar" title="Remote avatar not loaded for privacy">{(post.author || "F").slice(0,1).toUpperCase()}</span>}
        <div className="post-byline">
          <button type="button" className="author-profile-link" onClick={() => onOpenActor(actorUrl)}>{post.author || "Fediverse member"}</button>
          <small>{post.handle} <span>·</span> {timeAgo(post.published)} <span>·</span> {new URL(actorUrl).hostname}</small>
        </div>
        <span className="federated-source-pill">Fediverse</span>
      </div>
      {feedReason?.length ? <details className="feed-reason"><summary>Why this post?</summary><ul>{feedReason.map(reason => <li key={reason}>{reason}</li>)}</ul></details> : null}
      <p className="federated-post-content"><RichText value={preview} onHashtag={onHashtag} onMention={onMention}/></p>
      {!!attachments.length && <div className="federated-discovery-attachments" aria-label="Origin-hosted media attached to the federated post">
        {attachments.map((item,index) => <div className="federated-discovery-attachment" key={item.url+":"+index}>
          <FederatedRemoteAttachment attachment={item}/>
        </div>)}
      </div>}
      {!!post.labels.length && <div className="post-tags">{post.labels.slice(0,5).map(tag => <button key={tag} onClick={() => onHashtag(tag)}>#{tag}</button>)}</div>}
      <div className="post-actions federated-post-actions" aria-label="Federated post engagement">
        <button type="button" className={post.liked ? "action-on" : ""} aria-pressed={!!post.liked} onClick={onLike} aria-label={post.liked ? "Unlike federated post" : "Like federated post"}>♡ <span>{Number(post.likes||0).toLocaleString()} Like</span></button>
        <button type="button" onClick={()=>{setReplyOpen(value=>!value);setReplyError("");}} aria-expanded={replyOpen} aria-label={"Reply to federated post; "+Number(post.replies||0)+" replies"}>↪ <span>{Number(post.replies||0).toLocaleString()} Reply</span></button>
        <button type="button" className={saved ? "action-on" : ""} aria-pressed={saved} onClick={onSave} aria-label={saved ? "Remove federated bookmark" : "Save federated post"}>▣ <span>{saved ? "Saved" : "Save"}</span></button>
        <button type="button" className={post.boosted ? "action-on" : ""} aria-pressed={!!post.boosted} onClick={onRepost} aria-label={post.boosted ? "Undo repost" : "Repost federated post"}>⇄ <span>{Number(post.reposts||0).toLocaleString()} Repost</span></button>
        <button type="button" onClick={onShare} aria-label="Share federated post">↗ <span>Share</span></button>
        <a href={postUrl} target="_blank" rel="noopener noreferrer">Original ↗</a>
      </div>
      {replyOpen && <form className="federated-reply-composer" onSubmit={async event=>{
        event.preventDefault();const content=replyText.trim();if(!content||replyBusy)return;
        setReplyBusy(true);setReplyError("");
        try{await onReply(content);setReplyText("");setReplyOpen(false);}
        catch(error){setReplyError(error instanceof Error?error.message:"Could not send your federated reply.");}
        finally{setReplyBusy(false);}
      }}>
        <label><span>Reply in this Fediverse conversation</span><textarea value={replyText} onChange={event=>setReplyText(event.target.value)} maxLength={5000} rows={3} placeholder="Write a public reply…" disabled={replyBusy}/></label>
        <div className="federated-reply-meta"><small>Public reply · delivered to the originating instance and thread participants</small><span>{replyText.length}/5000</span></div>
        {replyError&&<p className="federated-reply-error" role="alert">{replyError}</p>}
        <div className="federated-reply-actions"><button type="submit" disabled={replyBusy||!replyText.trim()}>{replyBusy?"Sending…":"Send reply"}</button><button type="button" className="federation-secondary" disabled={replyBusy} onClick={()=>{setReplyOpen(false);setReplyError("");}}>Cancel</button></div>
      </form>}
    </article>
  );
}


type FederatedShortVideoProps = {
  post: FederatedDiscoveryPost;
  videoUrl: string;
  muted: boolean;
  following: boolean;
  saved: boolean;
  onToggleMute: () => void;
  onLike: () => void;
  onReply: (content: string) => Promise<void>;
  onRepost: () => void;
  onShare: () => void;
  onSave: () => void;
  onFollow: () => void;
  onOpenActor: (actorUrl: string) => void;
  onPlayback?: () => void;
};

export function FederatedShortVideoCard({
  post, videoUrl, muted, following, saved, onToggleMute,
  onLike, onReply, onRepost, onShare, onSave, onFollow, onOpenActor, onPlayback
}: FederatedShortVideoProps) {
  const [replyOpen,setReplyOpen]=React.useState(false);
  const [replyText,setReplyText]=React.useState("");
  const [replyBusy,setReplyBusy]=React.useState(false);
  const [replyError,setReplyError]=React.useState("");
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const sourceUrl = safeHttpsUrl(post.url);
  const videoAttachment = post.attachments?.find(item => item.url === videoUrl);
  const bloggerVideoUrl = videoAttachment?.storage === "blogger" ? safeBloggerMediaUrl(videoUrl) : "";
  const mediaUrl = bloggerVideoUrl || safeFederatedMediaUrl(videoUrl);
  const avatarUrl = post.avatarStorage === "blogger" ? safeBloggerMediaUrl(post.avatarUrl || "") : "";
  const [remoteVideoLoaded,setRemoteVideoLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  if (!actorUrl || !sourceUrl || !mediaUrl) return null;
  const instance = new URL(actorUrl).hostname;
  return (
    <article className="short-video-card federated-short-video-card" data-testagram-source="federation" data-video-card={post.objectId || post.url}>
      <div className="short-video-media">
        {bloggerVideoUrl || remoteVideoLoaded ? <UnifiedVideoPlayer
          immersive
          src={mediaUrl}
          title={post.title || "Federated video"}
          muted={muted}
          onError={() => { setFailed(true); }}
          onLoadedData={() => setFailed(false)}
          onPlayback={onPlayback}
          onDoubleClick={onLike}
        /> : <div className="federated-remote-video-consent"><button type="button" onClick={()=>setRemoteVideoLoaded(true)}>Load remote video</button><a href={mediaUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original media ↗</a><small>Remote media is not loaded automatically for privacy. The originating host may see your network address.</small></div>}
        {failed && <div className="video-player-status" role="alert">
          <span>Video unavailable at its originating instance.</span>
          <a href={mediaUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original media ↗</a>
        </div>}
      </div>
      <div className="short-video-overlay">
        <div className="short-video-copy">
          <button type="button" className="short-video-author" onClick={() => onOpenActor(actorUrl)}>
            {avatarUrl
              ? <img src={avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>
              : <span title="Remote avatar not loaded for privacy">{(post.author || "F").slice(0,1).toUpperCase()}</span>}
            @{post.author || post.handle || "Fediverse member"}
          </button>
          <button type="button" className={"short-video-follow" + (following ? " is-following" : "")}
            aria-pressed={following} onClick={onFollow}>{following ? "Following" : "＋ Follow"}</button>
          <span className="short-video-provider">FEDIVERSE · {instance}</span>
          <h3>{post.title || "Federated video"}</h3>
          <p>{post.handle} · Origin-hosted video</p>
          <a className="federated-video-original" href={sourceUrl} target="_blank" rel="noopener noreferrer">View original post ↗</a>
        </div>
        <div className="short-video-actions" aria-label="Federated video engagement">
          <button type="button" className={post.liked ? "action-on" : ""} aria-pressed={!!post.liked} onClick={onLike}>♡<small>{Number(post.likes || 0).toLocaleString() || "Like"}</small></button>
          <button type="button" onClick={()=>{setReplyOpen(value=>!value);setReplyError("");}} aria-expanded={replyOpen} aria-label="Reply to federated video">↪<small>{Number(post.replies || 0).toLocaleString() || "Reply"}</small></button>
          <button type="button" className={post.boosted ? "action-on" : ""} aria-pressed={!!post.boosted} onClick={onRepost}>⇄<small>{Number(post.reposts || 0).toLocaleString() || "Boost"}</small></button>
          <button type="button" onClick={onShare}>↗<small>Share</small></button>
          <button type="button" className={saved ? "action-on" : ""} aria-pressed={saved} onClick={onSave}>▣<small>{saved ? "Saved" : "Save"}</small></button>
          <button type="button" onClick={onToggleMute} aria-label={muted ? "Unmute federated video" : "Mute federated video"}>{muted ? "🔇" : "🔊"}<small>{muted ? "Sound off" : "Sound on"}</small></button>
        </div>
      </div>
      {replyOpen && <form className="federated-reply-composer federated-video-reply-composer" onSubmit={async event=>{
        event.preventDefault();const content=replyText.trim();if(!content||replyBusy)return;
        setReplyBusy(true);setReplyError("");
        try{await onReply(content);setReplyText("");setReplyOpen(false);}
        catch(error){setReplyError(error instanceof Error?error.message:"Could not send your federated reply.");}
        finally{setReplyBusy(false);}
      }}>
        <label><span>Reply to this federated video</span><textarea value={replyText} onChange={event=>setReplyText(event.target.value)} maxLength={5000} rows={2} placeholder="Write a public reply…" disabled={replyBusy}/></label>
        <div className="federated-reply-meta"><small>Public reply · delivered to the originating instance</small><span>{replyText.length}/5000</span></div>
        {replyError&&<p className="federated-reply-error" role="alert">{replyError}</p>}
        <div className="federated-reply-actions"><button type="submit" disabled={replyBusy||!replyText.trim()}>{replyBusy?"Sending…":"Send reply"}</button><button type="button" className="federation-secondary" disabled={replyBusy} onClick={()=>setReplyOpen(false)}>Cancel</button></div>
      </form>}
    </article>
  );
}
