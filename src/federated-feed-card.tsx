import type { FederatedDiscoveryPost } from "./organic-feed";
import { RichText } from "./social-rich-text";

type Props = {
  post: FederatedDiscoveryPost;
  timeAgo: (value: string) => string;
  onHashtag: (tag: string) => void;
  onMention: (handle: string) => void;
  feedReason?: string[];
};

function safeHttpsUrl(value: string): string {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function FederatedDiscoveryCard({ post, timeAgo, onHashtag, onMention, feedReason }: Props) {
  const postUrl = safeHttpsUrl(post.url);
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const fullText = post.title.trim();
  const preview = fullText.length > 360 ? fullText.slice(0, 357) + "…" : fullText;
  if (!postUrl) return null;

  return (
    <article className="post-card federated-post-card" data-testagram-source="federation" data-testagram-post={post.url}>
      <div className="post-top">
        <span className="post-avatar federated-post-avatar">F</span>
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
      {!!post.labels.length && (
        <div className="post-tags">
          {post.labels.slice(0, 5).map((tag) => (
            <button key={tag} onClick={() => onHashtag(tag)}>#{tag}</button>
          ))}
        </div>
      )}
      <div className="post-actions">
        <a href={postUrl} target="_blank" rel="noopener noreferrer">↗ <span>Read original post</span></a>
      </div>
    </article>
  );
}
