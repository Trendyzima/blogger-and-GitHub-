import { useEffect, useRef, useState } from "react";
import type { FederatedDiscoveryPost } from "./organic-feed";
import { RichText } from "./social-rich-text";
import { safeFederatedMediaUrl } from "./federation-media-url";

type ImportStatusJob = {
  id: string;
  status: string;
  last_error_code?: string | null;
  source_media_url?: string;
  source_media_type?: string;
  source_media_name?: string;
  provider_media_url?: string | null;
};

type Props = {
  post: FederatedDiscoveryPost;
  timeAgo: (value: string) => string;
  onHashtag: (tag: string) => void;
  onMention: (handle: string) => void;
  feedReason?: string[];
  onLike: () => void;
  onRepost: () => void;
  onImportMedia: (post: FederatedDiscoveryPost, rightsConfirmed: boolean) => Promise<void>;
  onImportStatus: (objectId: string) => Promise<{ jobs: ImportStatusJob[] }>;
  bloggerBlogId: string;
  onVerifyNativeMedia: (jobId: string, providerMediaUrl: string) => Promise<void>;
};

function safeHttpsUrl(value: string): string {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && (!parsed.port || parsed.port === "443") ? parsed.toString() : "";
  } catch {
    return "";
  }
}

const BLOGGER_MEDIA_HOST = /^(?:[^.]+\.)*(?:blogger\.googleusercontent\.com|bp\.blogspot\.com)$/i;
function isNativeBloggerVideoUrl(value:string):boolean {
  try { const url=new URL(value);return url.protocol==="https:"&&url.hostname.toLowerCase()==="www.blogger.com"&&url.pathname==="/video.g"&&(url.searchParams.get("token")||"").length>=8; }
  catch { return false; }
}
function safeBloggerMediaUrl(value: string): string {
  const safe = safeHttpsUrl(value);
  if (!safe) return "";
  try { const url=new URL(safe);return BLOGGER_MEDIA_HOST.test(url.hostname)||url.hostname.toLowerCase()==="www.blogger.com"&&url.pathname==="/video.g"&&(url.searchParams.get("token")||"").length>=8?safe:""; }
  catch { return ""; }
}

export function FederatedDiscoveryCard({ post, timeAgo, onHashtag, onMention, feedReason, onLike, onRepost, onImportMedia, onImportStatus, bloggerBlogId, onVerifyNativeMedia }: Props) {
  const postUrl = safeHttpsUrl(post.url);
  const actorUrl = safeHttpsUrl(post.actorUrl);
  const avatarUrl = safeBloggerMediaUrl(post.avatarUrl || "");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [loadedRemoteMedia, setLoadedRemoteMedia] = useState<Record<string, boolean>>({});
  const [importBusy, setImportBusy] = useState(false);
  const [importQueued, setImportQueued] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importJobs, setImportJobs] = useState<ImportStatusJob[]>([]);
  const [nativeUploadUrls, setNativeUploadUrls] = useState<Record<string,string>>({});
  const [nativeVerifyBusy, setNativeVerifyBusy] = useState("");
  const [nativeVerifyMessage, setNativeVerifyMessage] = useState("");
  const nativeEditorJobs = importJobs.filter(job => job.status === "awaiting_native_editor");
  const importStatusFetcher = useRef(onImportStatus);
  useEffect(() => { importStatusFetcher.current = onImportStatus; }, [onImportStatus]);
  useEffect(() => {
    if (!importQueued || !post.objectId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        const result = await importStatusFetcher.current(post.objectId!);
        if (cancelled) return;
        const jobs = Array.isArray(result.jobs) ? result.jobs : [];
        setImportJobs(jobs);
        if (!jobs.length) {
          setImportMessage("No import status is available yet. The background Blogger reconciliation may still be starting.");
        } else {
          const verified = jobs.filter(job => job.status === "verified").length;
          const pending = jobs.filter(job => ["queued", "fetching", "validated", "uploading", "retryable_failure"].includes(job.status)).length;
          const native = jobs.filter(job => job.status === "awaiting_native_editor").length;
          const external = jobs.filter(job => job.status === "awaiting_external_host").length;
          const failed = jobs.filter(job => ["blocked", "permanent_failure"].includes(job.status));
          if (pending && attempts < 24) {
            setImportMessage("Blogger verification in progress: " + verified + " of " + jobs.length + " attachment(s) verified.");
            timer = setTimeout(poll, 5000);
            return;
          }
          const messages: string[] = [];
          if (verified) messages.push(verified + " Blogger-hosted attachment(s) verified.");
          if (native) messages.push(native + " video(s) still require the Blogger native editor.");
          if (external) messages.push(external + " audio/document attachment(s) still need an approved host.");
          if (failed.length) messages.push(failed.length + " attachment(s) could not be imported: " + String(failed[0].last_error_code || "check import status") + ".");
          if (pending) messages.push("Some imports are still pending; check again later.");
          setImportMessage(messages.join(" ") || "No completed Blogger media imports were reported yet.");
        }
        if (attempts < 24 && (!jobs.length || jobs.some(job => ["queued", "fetching", "validated", "uploading", "retryable_failure"].includes(job.status)))) {
          timer = setTimeout(poll, 5000);
        }
      } catch {
        if (!cancelled && attempts < 24) timer = setTimeout(poll, 5000);
        else if (!cancelled) setImportMessage("Import was queued, but its verification status is temporarily unavailable. Check again later.");
      }
    };
    timer = setTimeout(poll, 2000);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [importQueued, post.objectId]);
  const fullText = post.title.trim();
  const preview = fullText.length > 360 ? fullText.slice(0, 357) + "…" : fullText;
  const attachments: Array<{ type:string; mediaType:string; name?:string; url:string; sourceUrl?:string; storage?:string; importStatus?:string; kind:"image"|"video"|"audio"|"link" }> = [];
  for (const item of (post.attachments || []).slice(0, 20)) {
    const url = safeHttpsUrl(item.url);
    const mediaType = String(item.mediaType || "").toLowerCase();
    if (!url) continue;
    const kind = item.type === "Image" || mediaType.startsWith("image/") ? "image"
      : mediaType.startsWith("video/") ? "video"
      : mediaType.startsWith("audio/") ? "audio" : "link";
    attachments.push({ ...item, url, sourceUrl: item.sourceUrl ? safeHttpsUrl(item.sourceUrl) : undefined, kind });
  }
  // Promote the current card to a validated Blogger copy as soon as its owner-scoped import job verifies; the status URL is never public.
  // Preserve the source URL only as an explicit attribution link, never as a media embed.
  // A pending, failed or unmatched import never promotes the original remote URL.
  const resolvedAttachments = attachments.map(item => {
    const verifiedJob = importJobs.find(job =>
      job.status === "verified" &&
      job.source_media_url === item.url &&
      !!job.provider_media_url
    );
    const bloggerUrl = item.storage === "blogger"
      ? safeBloggerMediaUrl(item.url)
      : safeBloggerMediaUrl(verifiedJob?.provider_media_url || "");
    const sourceUrl = safeHttpsUrl(item.sourceUrl || (verifiedJob ? item.url : ""));
    return { ...item, bloggerUrl, sourceUrl };
  });
  if (!postUrl) return null;

  return (
    <article className="post-card federated-post-card" data-testagram-source="federation" data-testagram-post={post.url}>
      <div className="post-top">
        {avatarUrl
          ? <img className="post-avatar federated-post-avatar" src={avatarUrl} alt="" loading="lazy" referrerPolicy="no-referrer"/>
          : <span className="post-avatar federated-post-avatar" title="Remote avatar not loaded for privacy">{(post.author || "F").slice(0,1).toUpperCase()}</span>}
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
        {resolvedAttachments.map((item,index) => {
          const bloggerUrl = item.bloggerUrl;
          const remoteUrl = bloggerUrl ? "" : safeFederatedMediaUrl(item.url);
          const sourceUrl = item.sourceUrl;
          return <div className="federated-discovery-attachment" key={item.url+":"+index}>
            {bloggerUrl && item.kind === "image" ? <a href={bloggerUrl} target="_blank" rel="noopener noreferrer" aria-label={item.name||"Open verified Blogger image"}><img src={bloggerUrl} alt={item.name||"Verified Blogger-hosted Fediverse image"} loading="lazy" referrerPolicy="no-referrer"/></a>
            : bloggerUrl && item.kind === "video" && isNativeBloggerVideoUrl(bloggerUrl) ? <iframe src={bloggerUrl} title={item.name||"Verified Blogger-hosted video"} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen/>
            : bloggerUrl && item.kind === "video" ? <video src={bloggerUrl} controls playsInline preload="metadata" aria-label={item.name||"Verified Blogger-hosted video"}/>
            : bloggerUrl && item.kind === "audio" ? <audio src={bloggerUrl} controls preload="none" aria-label={item.name||"Verified Blogger-hosted audio"}/>
            : remoteUrl && loadedRemoteMedia[remoteUrl] && item.kind === "image" ? <img src={remoteUrl} alt={item.name || "Remote federated image"} loading="lazy" referrerPolicy="no-referrer"/>
            : remoteUrl && loadedRemoteMedia[remoteUrl] && item.kind === "video" ? <video controls playsInline preload="metadata" aria-label={item.name || "Remote federated video"} ref={element=>{if(element&&!element.src){element.setAttribute("referrerpolicy","no-referrer");element.src=remoteUrl;}}}/>
            : remoteUrl && loadedRemoteMedia[remoteUrl] && item.kind === "audio" ? <audio controls preload="none" aria-label={item.name || "Remote federated audio"} ref={element=>{if(element&&!element.src){element.setAttribute("referrerpolicy","no-referrer");element.src=remoteUrl;}}}/>
            : remoteUrl && ["image","video","audio"].includes(item.kind) ? <div className="federated-remote-media-consent"><button type="button" className="federated-remote-media-link" onClick={() => setLoadedRemoteMedia(current => ({...current,[remoteUrl]:true}))}>Load remote {item.kind}</button><a href={remoteUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original ↗</a><small>Loading requests media directly from its originating server; Blueski does not store a copy.</small></div>
            : remoteUrl ? <a className="federated-remote-media-link" href={remoteUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original attachment ↗</a>
            : <small>Remote attachment unavailable.</small>}
            {bloggerUrl && sourceUrl && <small className="federated-media-source">Blogger-hosted copy · <a href={sourceUrl} target="_blank" rel="noopener noreferrer">Original media source</a></small>}
          </div>;
        })}
        {resolvedAttachments.every(item => !!item.bloggerUrl) ? <small>All displayed attachments are served from verified Blogger copies. Original Fediverse attribution is retained.</small> : <small>Remote media is not loaded automatically for privacy. Open an original attachment only when you choose. Import eligible attachments into your connected Blogger blog after confirming redistribution rights.</small>}
        {resolvedAttachments.some(item => !item.bloggerUrl) && <div className="federated-media-import">
          <label><input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)}/> I have permission to redistribute and re-host this media, and understand Blogger copies are publicly accessible.</label>
          <button type="button" disabled={!rightsConfirmed || importBusy || importQueued} onClick={async () => {
            setImportBusy(true);
            setImportMessage("");
            try {
              await onImportMedia(post, true);
              setImportQueued(true);
              setImportMessage("Import queued. Blogger verification is still pending.");
            } catch (error) {
              setImportMessage(error instanceof Error ? error.message : "Media import could not be started.");
            } finally {
              setImportBusy(false);
            }
          }}>{importBusy ? "Queueing media…" : importQueued ? "Import queued" : "Import media to Blogger"}</button>
          {importMessage && <small role="status" aria-live="polite">{importMessage}</small>}
          {nativeEditorJobs.length>0 && <div className="federated-native-video-handoff">
            <b>{nativeEditorJobs.length} video(s) need Blogger's native editor</b>
            <p>Open your own Blogger blog, upload the original video with Blogger's editor, publish or save the post, then synchronize that post's media into Testagram. Do not paste the remote Mastodon URL here.</p>
            {/^\d{5,30}$/.test(bloggerBlogId) && <a href={"https://www.blogger.com/blog/posts/"+encodeURIComponent(bloggerBlogId)} target="_blank" rel="noopener noreferrer">Open my Blogger posts ↗</a>}
            {nativeEditorJobs.map(job=><div className="federated-native-video-verify" key={job.id}>
              <label>Blogger-hosted video URL<input type="url" value={nativeUploadUrls[job.id]||""} placeholder="https://www.blogger.com/video.g?token=..." onChange={event=>setNativeUploadUrls(current=>({...current,[job.id]:event.currentTarget.value}))}/></label>
              <button type="button" disabled={nativeVerifyBusy===job.id||!safeBloggerMediaUrl(nativeUploadUrls[job.id]||"")} onClick={async()=>{
                setNativeVerifyBusy(job.id);setNativeVerifyMessage("");
                try{await onVerifyNativeMedia(job.id,nativeUploadUrls[job.id]);setNativeVerifyMessage("Blogger video verified. The Fediverse card will now use the Blogger-hosted copy.");setNativeUploadUrls(current=>({...current,[job.id]:""}));if(post.objectId){const result=await importStatusFetcher.current(post.objectId);setImportJobs(result.jobs||[])}}
                catch(error){setNativeVerifyMessage(error instanceof Error?error.message:"Blogger video could not be verified")}
                finally{setNativeVerifyBusy("")}
              }}>{nativeVerifyBusy===job.id?"Verifying…":"Verify Blogger upload"}</button>
            </div>)}
            {nativeVerifyMessage&&<small role="status" aria-live="polite">{nativeVerifyMessage}</small>}
          </div>}
        </div>}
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
