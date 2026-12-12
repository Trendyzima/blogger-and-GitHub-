import type { FederatedDiscoveryPost } from "./organic-feed";
import { RichText } from "./social-rich-text";

type Props = {
  post: FederatedDiscoveryPost;
  timeAgo: (value: string) => string;
  onHashtag: (tag: string) => void;
  onMention: (handle: string) => void;
  feedReason?: string[];
  onLike: () => void;
  onRepost: () => void;
};

function safeHttpsUrl(value: string): string {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && (!parsed.port || parsed.port === "443") ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function FederatedDiscoveryCard({ post, timeAgo, onHashtag, onMention, feedReason, onLike, onRepost }: Props) {
  const postUrl = safeHttpsUrl(post.url);
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const fullText = post.title.trim();
  const preview = fullText.length > 360 ? fullText.slice(0, 357) + "…" : fullText;
  const attachments: Array<{ type:string; mediaType:string; name?:string; url:string; kind:"image"|"video"|"audio"|"link" }> = [];
  for (const item of (post.attachments || []).slice(0, 8)) {
    const url = safeHttpsUrl(item.url);
    const mediaType = String(item.mediaType || "").toLowerCase();
    if (!url) continue;
    const kind = item.type === "Image" || mediaType.startsWith("image/") ? "image"
      : mediaType.startsWith("video/") ? "video"
      : mediaType.startsWith("audio/") ? "audio" : "link";
    attachments.push({ ...item, url, kind });
  }
  if (!postUrl) return null;

  return (
    <article className="post-card federated-post-card" data-testagram-source="federation" data-testagram-post={post.url}>
      <div className="post-top">
        {post.avatarUrl && safeHttpsUrl(post.avatarUrl)
          ? <img className="post-avatar federated-post-avatar" src={safeHttpsUrl(post.avatarUrl)} alt="" loading="lazy" referrerPolicy="no-referrer"/>
          : <span className="post-avatar federated-post-avatar">{(post.author || "F").slice(0,1).toUpperCase()}</span>}
        <div className="post-byline">
          {actorUrl
            ? <a className="author-profile-link" href={actorUrl} target="_blank" rel="noopener noreferrer">{post.author || "Fediverse member"}</a>
            : <b>{post.author || "Fediverse member"}</b>}
          <small>{post.handle}{post.personalized ? " · Following" : ""} <span>·</span> {timeAgo(post.published)}</small>
        </div>
        <span className="federated-source-pill">Fediverse</span>
      </div>
      {feedReason?.length ? <details className="feed-reason"><summary>Why this post?</summary><ul>{feedReason.map((reason) => <li key={reason}>{reason}</li>)}</ul></details> : null}
      <p className="federated-post-content"><RichText value={preview} onHashtag={onHashtag} onMention={onMention}/></p>
      {!!attachments.length && <div className="federated-discovery-attachments" aria-label="Media attached to the original federated post">
        {attachments.map((item,index) => <div className="federated-discovery-attachment" key={item.url+":"+index}>
          {item.kind === "image" ? <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.name||"Open original remote image"}><img src={item.url} alt={item.name||"Image from the original Fediverse post"} loading="lazy" referrerPolicy="no-referrer"/></a>
          : item.kind === "video" ? <video src={item.url} controls playsInline preload="metadata" aria-label={item.name||"Video from the original Fediverse post"}/>
          : item.kind === "audio" ? <audio src={item.url} controls preload="none" aria-label={item.name||"Audio from the original Fediverse post"}/>
          : <a href={item.url} target="_blank" rel="noopener noreferrer">Open original attachment ↗</a>}
        </div>)}
        <small>Remote media · hosted by the originating server · not copied into Testagram storage</small>
      </div>}
      {!!post.labels.length && (
        <div className="post-tags">
          {post.labels.slice(0, 5).map((tag) => (
            <button key={tag} onClick={() => onHashtag(tag)}>#{tag}</button>
          ))}
        </div>
      )}
      <div className="post-actions federated-post-actions" aria-label="Federated post engagement">
        <button type="button" className={post.liked ? "action-on" : ""} aria-pressed={!!post.liked} onClick={onLike} aria-label={post.liked ? "Unlike federated post" : "Like federated post"}>♡ <span>{Number(post.likes||0).toLocaleString()} Like</span></button>
        <a href={postUrl} target="_blank" rel="noopener noreferrer" aria-label={Number(post.replies||0)+" replies; open original conversation"}>↪ <span>{Number(post.replies||0).toLocaleString()} Reply</span></a>
        <button type="button" className={post.boosted ? "action-on" : ""} aria-pressed={!!post.boosted} onClick={onRepost} aria-label={post.boosted ? "Undo repost" : "Repost federated post"}>⇄ <span>{Number(post.reposts||0).toLocaleString()} Repost</span></button>
        <a href={postUrl} target="_blank" rel="noopener noreferrer">↗ <span>Original</span></a>
      </div>
    </article>
  );
}
