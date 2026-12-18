import React from "react";

type ConnectedBlog = { blog_id: string; name: string; url?: string; role?: string };
type Status = {
  configured: boolean;
  gmailAuthorized: boolean;
  draftModeConfirmed: boolean;
  videoInAppSupported?: boolean;
};

export function BloggerMail2BloggerSettings({ apiBase, blogs }: { apiBase: string; blogs: ConnectedBlog[] }) {
  const validBlogs = blogs.filter(blog => /^\d{5,30}$/.test(String(blog.blog_id || "")));
  const [blogId, setBlogId] = React.useState("");
  const [emailAddress, setEmailAddress] = React.useState("");
  const [draftConfirmed, setDraftConfirmed] = React.useState(false);
  const [status, setStatus] = React.useState<Status>({ configured: false, gmailAuthorized: false, draftModeConfirmed: false });
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");

  React.useEffect(() => {
    if (!validBlogs.length) { setBlogId(""); return; }
    if (!validBlogs.some(blog => blog.blog_id === blogId)) setBlogId(validBlogs[0].blog_id);
  }, [validBlogs, blogId]);

  const refresh = React.useCallback(async (selectedBlogId: string) => {
    if (!apiBase || !selectedBlogId) return;
    setBusy(true);
    try {
      const response = await fetch(apiBase + "/api/media/mail2blogger-settings?blogId=" + encodeURIComponent(selectedBlogId), {
        credentials: "include", cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Mail2Blogger settings could not be loaded.");
      setStatus({
        configured: !!data.configured,
        gmailAuthorized: !!data.gmailAuthorized,
        draftModeConfirmed: !!data.draftModeConfirmed,
        videoInAppSupported: !!data.videoInAppSupported
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mail2Blogger settings could not be loaded.");
    } finally {
      setBusy(false);
    }
  }, [apiBase]);

  React.useEffect(() => { void refresh(blogId); }, [blogId, refresh]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!blogId || busy || !draftConfirmed) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/media/mail2blogger-settings", {
        method: "PUT", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({ blogId, emailAddress, saveAsDraftConfirmed: true })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Mail2Blogger settings could not be saved.");
      setEmailAddress("");
      setStatus(current => ({ ...current, configured: true, draftModeConfirmed: true }));
      setMessage("Blogger email-to-post is configured. The secret address was encrypted and will not be shown again.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mail2Blogger settings could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!blogId || busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/media/mail2blogger-settings?blogId=" + encodeURIComponent(blogId), {
        method: "DELETE", credentials: "include"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Mail2Blogger settings could not be removed.");
      setStatus(current => ({ ...current, configured: false, draftModeConfirmed: false }));
      setEmailAddress(""); setDraftConfirmed(false);
      setMessage("Mail2Blogger address removed. Existing Blogger media is not affected.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mail2Blogger settings could not be removed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(apiBase + "/api/media/mail2blogger-authorization", {
        method: "DELETE", credentials: "include"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Gmail authorization could not be removed.");
      setStatus({ configured: false, gmailAuthorized: false, draftModeConfirmed: false });
      setEmailAddress(""); setDraftConfirmed(false);
      setMessage("Testagram removed its encrypted Gmail send token and saved Blogger posting addresses. To revoke Google's app grant too, remove Testagram from your Google Account security settings.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gmail authorization could not be removed.");
    } finally {
      setBusy(false);
    }
  };

  return <section id="settings-blogger-mail2blogger" className="page-create-form blogger-mail2blogger-settings" aria-labelledby="blogger-mail2blogger-title">
    <h3 id="blogger-mail2blogger-title">Direct Blogger image uploads</h3>
    <p>Send photos from your phone or computer directly to Blogger using its official Post using email feature. Blogger stores the resulting image; Testagram verifies the saved Blogger draft before attaching it to a profile, post or reply.</p>
    {!validBlogs.length ? <p>Connect a Blogger blog first. This setting is available separately for each connected blog.</p> : <>
      <label className="profile-avatar-blog-select">Connected Blogger blog
        <select value={blogId} onChange={event => { setBlogId(event.target.value); setEmailAddress(""); setDraftConfirmed(false); setMessage(""); }} disabled={busy}>
          {validBlogs.map(blog => <option key={blog.blog_id} value={blog.blog_id}>{blog.name || "Connected Blogger blog"} · {blog.blog_id}</option>)}
        </select>
      </label>
      <p>Authorize the Gmail account that should send photos to this Blogger blog. It can be different from your Testagram sign-in and linked Blogger account.</p>
      <div className="blogger-mail2blogger-status" role="status">
        <span>{status.gmailAuthorized ? "Gmail sending authorized" : "Gmail authorization required"}</span>
        <span>{status.configured ? "Blogger email-to-post configured" : "Blogger email-to-post not configured"}</span>
      </div>
      {!status.gmailAuthorized && <><p>Google will ask for the <code>gmail.send</code> permission, which lets Testagram send email on your behalf. This feature sends only the selected image to the Blogger address you save; it does not read your inbox. Google classifies this as a sensitive scope, so production OAuth verification may be required.</p><a className="settings-action" href={apiBase + "/auth/blogger/mail2blogger/start"}>Authorize Gmail for Blogger image uploads</a></>}
      {status.configured ? <div className="blogger-mail2blogger-configured">
        <p>The Blogger posting address is encrypted at rest and hidden after saving.</p>
        <button type="button" className="settings-action" onClick={() => void remove()} disabled={busy}>Remove saved Blogger posting address</button>
      </div> : <form onSubmit={save} className="blogger-mail2blogger-form">
        <ol>
          <li>Open Blogger and choose this blog.</li>
          <li>Go to Settings → Email → Post using email.</li>
          <li>Choose <b>Save emails as draft posts</b>, not publish immediately, then create the secret posting address.</li>
          <li>Paste that address below. It must end in <code>@blogger.com</code>.</li>
        </ol>
        <label>Blogger Post using email address
          <input type="email" autoComplete="off" value={emailAddress} onChange={event => setEmailAddress(event.target.value)} placeholder="your-blog.secret-word@blogger.com" required disabled={busy || !status.gmailAuthorized}/>
        </label>
        <label className="blogger-mail2blogger-confirm">
          <input type="checkbox" checked={draftConfirmed} onChange={event => setDraftConfirmed(event.target.checked)} disabled={busy || !status.gmailAuthorized}/>
          I have set Blogger to save incoming emails as drafts, not publish them immediately.
        </label>
        <button type="submit" className="settings-action" disabled={busy || !status.gmailAuthorized || !draftConfirmed || !emailAddress.trim()}>{busy ? "Saving…" : "Securely save Blogger upload settings"}</button>
      </form>}
      <aside className="blogger-mail2blogger-warning">
        <b>Protect this address.</b> Anyone who knows a Mail2Blogger address can post to that blog as its owner. Testagram encrypts the address and sends images only to the saved Blogger address. Remove it here if it is exposed, then rotate it in Blogger.
      </aside>
      <p className="blogger-mail2blogger-limits">JPEG photos up to 12 MB are optimized in your browser to 3 MB before delivery. PNG and GIF files must already be 3 MB or smaller; video ingestion is not enabled. Videos continue through Blogger's editor until Google documents and verifies an in-app route.</p>
      {status.gmailAuthorized && <button type="button" className="settings-action" onClick={() => void disconnect()} disabled={busy}>Disconnect Gmail and remove all Mail2Blogger settings</button>}
    </>}
    {message && <p className="profile-avatar-upload-message" role="status">{message}</p>}
  </section>;
}
