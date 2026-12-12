import React from "react";
import { prepareBloggerMediaUpload, verifyBloggerMediaUpload, type PreparedBloggerMediaUpload, type BloggerMediaUploadProgress } from "./media-upload-orchestrator";

type ConnectedBlog = { blog_id: string; name: string; url?: string; role?: string };
export function BloggerMediaLibraryUploader({ apiBase, blogs, onAssets }: {
  apiBase: string;
  blogs: ConnectedBlog[];
  onAssets: (assets: any[]) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const validBlogs = blogs.filter(blog => /^\d{5,30}$/.test(String(blog.blog_id || "")));
  const [blogId, setBlogId] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [pending, setPending] = React.useState<PreparedBloggerMediaUpload | null>(null);
  const [pendingFailed, setPendingFailed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [progress, setProgress] = React.useState<BloggerMediaUploadProgress | null>(null);

  React.useEffect(() => {
    if (!validBlogs.length) { setBlogId(""); return; }
    if (!validBlogs.some(blog => blog.blog_id === blogId)) setBlogId(validBlogs[0].blog_id);
  }, [blogs, blogId]);

  const choose = (next: File | null) => {
    setMessage(""); setProgress(null); setPending(null); setPendingFailed(false);
    if (!next) { setFile(null); return; }
    if (!["image/jpeg", "image/png", "image/gif"].includes(next.type)) {
      setFile(null); if (inputRef.current) inputRef.current.value = "";
      setMessage("Choose a JPEG, PNG or GIF image. Other image formats are not enabled for this Blogger email-post route.");
      return;
    }
    if (next.size < 1 || next.size > 12 * 1024 * 1024) {
      setFile(null); if (inputRef.current) inputRef.current.value = "";
      setMessage("Images must be between 1 byte and 12 MB. JPEGs are optimized to 3 MB; PNG/GIF files must be 3 MB or smaller.");
      return;
    }
    setFile(next);
  };

  const refreshLibrary = async () => {
    const response = await fetch(apiBase + "/api/media", { credentials: "include", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Blogger media library could not be refreshed.");
    onAssets(Array.isArray(data.media) ? data.media : []);
  };

  const verify = async (prepared = pending, busyAlready = false) => {
    if (!prepared || (busy && !busyAlready)) return;
    if (!busyAlready) setBusy(true);
    setMessage("Checking Blogger for the saved image…");
    try {
      const asset = await verifyBloggerMediaUpload(apiBase, prepared, setProgress);
      await refreshLibrary();
      setPending(null); setPendingFailed(false); setFile(null); setProgress(null);
      setMessage("Verified Blogger-hosted image added to your media library: " + asset.filename);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Blogger image verification is still pending.";
      setMessage(text);
      if (text.startsWith("Blogger published this email") || text.startsWith("Blogger did not accept this image upload")) setPendingFailed(true);
    } finally { if (!busyAlready) setBusy(false); }
  };

  const upload = async () => {
    if (!file || !blogId || busy || pending) return;
    setBusy(true); setMessage("Sending your image to Blogger…");
    try {
      const prepared = await prepareBloggerMediaUpload({
        apiBase, blogId, file, altText: file.name,
        onProgress: setProgress
      });
      setPending(prepared);
      setMessage("Image sent to Blogger. Waiting for Blogger to create and verify its draft…");
      await verify(prepared, true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Blogger image upload could not be started.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return <section className="blogger-media-uploader" aria-busy={busy}>
    <div className="blogger-media-uploader-heading">
      <div><b>Upload a photo directly to Blogger</b><p>Choose a local JPEG, PNG or GIF. Testagram sends it through Blogger's official email-post feature and adds it to this library only after verification.</p></div>
      <span>JPEG source up to 12 MB · 3 MB delivered</span>
    </div>
    {validBlogs.length > 0 ? <label className="blogger-media-uploader-blog">Save to Blogger blog
      <select value={blogId} onChange={event => { setBlogId(event.target.value); setPending(null); setMessage(""); }} disabled={busy || !!pending}>
        {validBlogs.map(blog => <option key={blog.blog_id} value={blog.blog_id}>{blog.name || "Connected Blogger blog"} · {blog.blog_id}</option>)}
      </select>
    </label> : <p>Connect a Blogger blog in Settings before uploading.</p>}
    <div className="blogger-media-uploader-actions">
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif" onChange={event => choose(event.currentTarget.files?.[0] || null)} aria-label="Choose an image from this device" disabled={busy || !!pending}/>
      {file && <span>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</span>}
      <button type="button" className="settings-action" onClick={() => void upload()} disabled={busy || !file || !blogId || !!pending}>{busy ? "Uploading…" : "Upload to Blogger"}</button>
    </div>
    {pending && <div className="blogger-media-pending" role="status">
      <span>{pending.filename} · waiting for Blogger draft verification</span>
      {pendingFailed ? <button type="button" className="settings-action" onClick={() => { setPending(null); setPendingFailed(false); setFile(null); setMessage("Failed upload cleared. Check Blogger drafts and correct Mail2Blogger settings before retrying."); }} disabled={busy}>Clear failed upload and choose again</button> : <button type="button" className="settings-action" onClick={() => void verify(pending)} disabled={busy}>{busy ? "Checking…" : "Check upload status"}</button>}
    </div>}
    {busy && progress && <p className="blogger-media-progress" role="status">{progress.message}</p>}
    {message && <p className="blogger-media-message" role="status">{message}</p>}
    <small>Direct in-app upload supports images only. Videos continue through Blogger's editor. The media library stores verified Blogger references, not local binaries.</small>
  </section>;
}
