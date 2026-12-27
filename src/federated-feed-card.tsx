import * as React from "react";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { RichText } from "./social-rich-text";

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
      /^(?:\\d{1,3}\\.){3}\\d{1,3}$/.test(host) || host.startsWith("[");
    return parsed.protocol === "https:" && !parsed.username && !parsed.password &&
      (!parsed.port || parsed.port === "443") && !privateHost ? parsed.href : "";
  } catch {
    return "";
  }
}

export function FederatedDiscoveryCard({ post, timeAgo, onHashtag, onMention, onOpenActor, feedReason, onLike, onReply, onRepost, onShare, saved, onSave }: Props) {
  const [replyOpen,setReplyOpen]=React.useState(false);
  const [replyText,setReplyText]=React.useState("");
  const [replyBusy,setReplyBusy]=React.useState(false);
  const [replyError,setReplyError]=React.useState("");
  const postUrl = safeHttpsUrl(post.url);
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const avatarUrl = safeHttpsUrl(post.avatarUrl || "");
  const title = post.title.trim();
  const preview = title.length > 360 ? title.slice(0, 357) + "…" : title;
  const attachments = (post.attachments || []).slice(0, 20).flatMap(item => {
    const url = safeHttpsUrl(item.url);
    if (!url) return [];
    const mediaType = String(item.mediaType || "").toLowerCase().split(";", 1)[0].trim();
    const kind = item.type === "Image" || mediaType.startsWith("image/") ? "image"
      : mediaType.startsWith("video/") ? "video"
      : mediaType.startsWith("audio/") ? "audio" : "link";
    return [{ ...item, url, mediaType, kind }];
  });
  if (!postUrl || !actorUrl) return null;

  return (
    <article className="post-card federated-post-card" data-testagram-source="federation" data-testagram-post={post.url}>
      <div className="post-top">
        {avatarUrl
          ? <img className="post-avatar federated-post-avatar" src={avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>
          : <span className="post-avatar federated-post-avatar" title="Remote avatar not loaded">{(post.author || "F").slice(0,1).toUpperCase()}</span>}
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
          {item.kind === "image" ? <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.name || "Open original remote image"}><img src={item.url} alt={item.name || "Federated image"} loading="lazy" decoding="async" referrerPolicy="no-referrer"/></a>
          : item.kind === "video" ? <video src={item.url} controls playsInline preload="metadata" ref={node=>{if(node)node.setAttribute("referrerpolicy","no-referrer")}} aria-label={item.name || "Federated video"}/>
          : item.kind === "audio" ? <audio src={item.url} controls preload="none" ref={node=>{if(node)node.setAttribute("referrerpolicy","no-referrer")}} aria-label={item.name || "Federated audio"}/>
          : <a className="federated-remote-media-link" href={item.url} target="_blank" rel="noopener noreferrer">Open original attachment ↗</a>}
        </div>)}
        <small className="federated-media-source">ORIGIN-HOSTED MEDIA · Loaded directly from the originating instance. Blueski does not import, proxy, cache or re-host these bytes.</small>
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
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const sourceUrl = safeHttpsUrl(post.url);
  const mediaUrl = safeHttpsUrl(videoUrl);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [active, setActive] = React.useState(false);
  const [near, setNear] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [replyOpen,setReplyOpen]=React.useState(false);
  const [replyText,setReplyText]=React.useState("");
  const [replyBusy,setReplyBusy]=React.useState(false);
  const [replyError,setReplyError]=React.useState("");

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    const root = node.closest<HTMLElement>(".short-video-feed");
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      setActive(true);
      return () => node.pause();
    }
    const activeObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.target === node) {
        setActive(entry.isIntersecting && entry.intersectionRatio >= 0.68);
      }
    }, { root, threshold: [0, 0.35, 0.68, 0.9] });
    const preloadObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.target === node) setNear(entry.isIntersecting);
    }, { root, rootMargin: "650px 0px 650px 0px", threshold: 0.01 });
    activeObserver.observe(node);
    preloadObserver.observe(node);
    const visibility = () => {
      if (document.visibilityState !== "visible") node.pause();
      else if (active && !muted) void node.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      activeObserver.disconnect();
      preloadObserver.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      node.pause();
    };
  }, [mediaUrl]);

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    if (active && document.visibilityState === "visible" && !failed) {
      node.muted = muted;
      void node.play().catch(() => undefined);
    } else {
      node.pause();
    }
  }, [active, muted, near, failed]);

  if (!actorUrl || !sourceUrl || !mediaUrl) return null;
  const instance = new URL(actorUrl).hostname;
  return (
    <article className="short-video-card federated-short-video-card" data-testagram-source="federation" data-video-card={post.objectId || post.url}>
      <div className="short-video-media">
        <video
          ref={node=>{videoRef.current=node;if(node)node.setAttribute("referrerpolicy","no-referrer")}}
          src={near ? mediaUrl : undefined}
          autoPlay={active}
          muted={muted}
          playsInline
          loop
          preload={active ? "auto" : near ? "metadata" : "none"}
          onError={() => setFailed(true)}
          onLoadedData={() => setFailed(false)}
          onPlay={onPlayback}
          onDoubleClick={onLike}
          aria-label={post.title || "Federated video"}
        />
        {failed && <div className="video-player-status" role="alert">
          <span>Video unavailable at its originating instance.</span>
          <a href={mediaUrl} target="_blank" rel="noopener noreferrer">Open original media ↗</a>
        </div>}
      </div>
      <div className="short-video-overlay">
        <div className="short-video-copy">
          <button type="button" className="short-video-author" onClick={() => onOpenActor(actorUrl)}>
            {post.avatarUrl && safeHttpsUrl(post.avatarUrl)
              ? <img src={safeHttpsUrl(post.avatarUrl)} alt="" loading="lazy" referrerPolicy="no-referrer"/>
              : <span>{(post.author || "F").slice(0,1).toUpperCase()}</span>}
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
      </div>
    </article>
  );
}
