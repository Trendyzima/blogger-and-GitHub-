import React from "react";
import { fingerprintYouTubeFile } from "./youtube-file-fingerprint";

type Props = {
  apiBase: string;
  ownerId: string;
  file: File;
  title: string;
  description: string;
  onUploaded: (result: { videoId: string; watchUrl: string; privacyStatus: string; listedInPublicFeed: boolean }) => void;
};

const CHUNK_BYTES = 8 * 1024 * 1024;
const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

function requestChunk(url: string, file: File, start: number, end: number, total: number, onProgress: (loaded: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("Content-Range", `bytes ${start}-${end}/${total}`);
    xhr.upload.onprogress = event => onProgress(Math.min(event.loaded, end - start + 1));
    xhr.onload = () => {
      let data: any = {};
      try { data = JSON.parse(xhr.responseText || "{}"); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(Object.assign(new Error(data.error || "YouTube did not accept this video chunk"), { status: xhr.status, data }));
    };
    xhr.onerror = () => reject(new Error("Network interrupted during video upload"));
    xhr.ontimeout = () => reject(new Error("Video upload chunk timed out"));
    xhr.timeout = 240000;
    xhr.send(file.slice(start, end + 1));
  });
}

export function YouTubeVideoUploader({ apiBase, ownerId, file, title, description, onUploaded }: Props) {
  const [connected, setConnected] = React.useState<boolean | null>(null);
  const [uploadEnabled, setUploadEnabled] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [message, setMessage] = React.useState("");
  const [uploadId, setUploadId] = React.useState("");
  const [channelId, setChannelId] = React.useState("");
  const [privacyStatus, setPrivacyStatus] = React.useState<"public" | "unlisted" | "private">("public");
  const [madeForKids, setMadeForKids] = React.useState(false);
  const storageKey = `testagram:youtube-upload:v2:${ownerId}:${encodeURIComponent(file.name)}:${file.size}:${file.lastModified}`;

  React.useEffect(() => {
    let active = true;
    fetch(apiBase + "/api/youtube/status", { credentials: "include" })
      .then(response => response.json())
      .then(data => { if (active) { setConnected(!!data.connected); setUploadEnabled(!!data.uploadEnabled); setChannelId(String(data.connection?.channel_id || "")); } })
      .catch(() => { if (active) setConnected(false); });
    setUploadId("");
    return () => { active = false; };
  }, [apiBase, storageKey]);

  const getStatus = async (id: string, expectedFingerprint: string) => {
    const response = await fetch(apiBase + "/api/youtube/uploads/" + encodeURIComponent(id), { credentials: "include" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not recover the video upload");
    if (data.fileFingerprint !== expectedFingerprint || data.channelId !== channelId || data.mimeType !== file.type.toLowerCase()) {
      throw new Error("This saved upload belongs to a different file or YouTube channel. Start a new upload.");
    }
    return data;
  };

  const upload = async () => {
    if (busy) return;
    if (!ownerId || !file || file.size < 1 || file.size > 2 * 1024 * 1024 * 1024) {
      setMessage("Choose a non-empty video up to 2 GB.");
      return;
    }
    if (!["video/mp4", "video/webm", "video/quicktime", "video/3gpp", "video/3gpp2"].includes(file.type.toLowerCase())) {
      setMessage("Choose an MP4, WebM or QuickTime video.");
      return;
    }
    setBusy(true); setMessage("Checking file identity before upload…"); setProgress(0);
    try {
      const fileFingerprint = await fingerprintYouTubeFile(file);
      const uploadStorageKey = storageKey + ":" + channelId + ":" + fileFingerprint + ":" + file.type.toLowerCase() + ":" + encodeURIComponent(title.trim() || file.name.replace(/\.[^.]+$/, "")) + ":" + encodeURIComponent(description) + ":" + privacyStatus + ":" + (madeForKids ? "1" : "0");
      let id = "";
      try { id = localStorage.getItem(uploadStorageKey) || ""; } catch {}
      setUploadId(id);
      if (!id) {
        let key = "";
        try { key = localStorage.getItem(uploadStorageKey + ":key") || ""; } catch {}
        if (!key) {
          key = crypto.randomUUID().replace(/-/g, "");
          try { localStorage.setItem(uploadStorageKey + ":key", key); } catch {}
        }
        const response = await fetch(apiBase + "/api/youtube/uploads", {
          method: "POST", credentials: "include",
          headers: { "content-type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify({ metadata: { title: title.trim() || file.name.replace(/\.[^.]+$/, ""), description, privacyStatus, madeForKids }, mimeType: file.type.toLowerCase(), totalBytes: file.size, fileFingerprint }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "YouTube upload could not start");
        id = data.uploadId;
        setUploadId(id);
        try { localStorage.setItem(uploadStorageKey, id); } catch {}
      }
      let status = await getStatus(id, fileFingerprint);
      if (status.status === "expired" || status.status === "failed") {
        try { localStorage.removeItem(uploadStorageKey); localStorage.removeItem(uploadStorageKey + ":key"); } catch {}
        setUploadId("");
        throw new Error("This YouTube upload can no longer be resumed. Start a new upload for this file.");
      }
      if (status.status === "succeeded") {
        try { localStorage.removeItem(uploadStorageKey); localStorage.removeItem(uploadStorageKey + ":key"); } catch {}
        setUploadId("");
        onUploaded({ videoId: status.videoId, watchUrl: status.watchUrl, privacyStatus: status.privacyStatus, listedInPublicFeed: !!status.listedInPublicFeed });
        return;
      }
      let offset = Number(status.uploadedBytes || 0);
      setProgress(Math.floor(offset / file.size * 100));
      let retries = 0;
      while (offset < file.size) {
        const end = Math.min(offset + CHUNK_BYTES, file.size) - 1;
        try {
          const result = await requestChunk(apiBase + "/api/youtube/uploads/" + encodeURIComponent(id) + "/chunk", file, offset, end, file.size, loaded => {
            setProgress(Math.min(99, Math.floor((offset + loaded) / file.size * 100)));
          });
          if (result.status === "processing" || result.status === "succeeded") { offset = file.size; break; }
          const next = Number(result.uploadedBytes);
          if (!Number.isSafeInteger(next) || next <= offset || next > file.size) throw new Error("YouTube did not acknowledge the uploaded byte range");
          offset = next; retries = 0; setProgress(Math.floor(offset / file.size * 100));
        } catch (error) {
          status = await getStatus(id, fileFingerprint);
          const recovered = Number(status.uploadedBytes || 0);
          if (status.status === "processing" || status.status === "succeeded") { offset = file.size; break; }
          if (recovered > offset) { offset = recovered; retries = 0; continue; }
          if (++retries > 3) throw error;
          await sleep(900 * retries);
        }
      }
      setProgress(100);
      setMessage("Video bytes accepted by YouTube. Waiting for provider processing and channel verification…");
      for (let attempt = 0; attempt < 45; attempt++) {
        status = await getStatus(id, fileFingerprint);
        if (status.status === "succeeded") {
          try { localStorage.removeItem(uploadStorageKey); localStorage.removeItem(uploadStorageKey + ":key"); } catch {}
          onUploaded({ videoId: status.videoId, watchUrl: status.watchUrl, privacyStatus: status.privacyStatus, listedInPublicFeed: !!status.listedInPublicFeed });
          return;
        }
        if (status.status === "failed") throw new Error(status.error || "YouTube could not process this video");
        setMessage("YouTube has stored the video. Processing and feed verification are still underway…");
        await sleep(2000);
      }
      setMessage("YouTube accepted the video and is still processing it. Reopen this upload with the same file to check or resume verification.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Video upload failed. Your progress can be recovered by selecting the same file again.");
    } finally { setBusy(false); }
  };

  if (connected === false || (connected === true && uploadEnabled === false)) return <div className="youtube-upload-panel"><p>{connected ? "Reconnect your YouTube channel and approve video-upload permission to upload from Testagram." : "Connect your own YouTube channel to upload videos."}</p><a className="secondary-btn" href={apiBase + "/auth/youtube/start"}>{connected ? "Reconnect with upload permission" : "Connect my YouTube channel"}</a></div>;
  return <section className="youtube-upload-panel" aria-busy={busy}>
    <label>YouTube visibility <select value={privacyStatus} onChange={event => setPrivacyStatus(event.target.value as typeof privacyStatus)} disabled={busy || !!uploadId}><option value="public">Public · show in Testagram feeds</option><option value="unlisted">Unlisted · link only</option><option value="private">Private · only me</option></select></label>
    <label className="youtube-upload-kids"><input type="checkbox" checked={madeForKids} onChange={event => setMadeForKids(event.currentTarget.checked)} disabled={busy || !!uploadId}/> This video is made for kids</label>
    <button type="button" className="secondary-btn" disabled={busy || connected !== true || uploadEnabled !== true} onClick={() => void upload()}>{busy ? "Uploading to your YouTube channel…" : uploadId ? "Resume / verify YouTube upload" : "Upload video to my YouTube channel"}</button>
    {busy && <progress max="100" value={progress} aria-label="Video upload progress" aria-valuetext={progress+" percent uploaded"}/>}
    {busy && <small>{progress}% uploaded · resumable 8 MB chunks</small>}
    {message && <p role="status" aria-live="polite" aria-atomic="true">{message}</p>}
    <small>Testagram sends video chunks to YouTube using your own channel authorization. Upload progress and the provider processing check are reported separately. The video enters public feeds only after YouTube confirms processing, public visibility and embeddability.</small>
  </section>;
}
