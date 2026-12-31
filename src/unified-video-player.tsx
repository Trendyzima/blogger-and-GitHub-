import * as React from "react";
import type { VideoCaptionTrack } from "./blogger";
import { resolveTrustedVideoEmbed } from "./video-embed";

export type UnifiedVideoPlayerProps = {
  src: string;
  title?: string;
  muted?: boolean;
  referrerPolicy?: "no-referrer" | "origin" | "strict-origin" | "strict-origin-when-cross-origin" | "no-referrer-when-downgrade" | "origin-when-cross-origin" | "same-origin" | "unsafe-url";
  poster?: string;
  captions?: VideoCaptionTrack[];
  immersive?: boolean;
  onPlayback?: () => void;
  onError?: () => void;
  onLoadedData?: () => void;
  onDoubleClick?: () => void;
  className?: string;
  postKey?: string;
  apiBase?: string;
};

/**
 * One source-neutral HTML5 player for Blogger and origin-hosted ActivityPub media.
 * Direct media bytes are requested from their validated owner URL, never proxied.
 *
 * Visibility and source readiness are deliberately coordinated: the source is
 * attached before an active player is asked to play, and canplay retries the
 * request if the browser was not ready on the first attempt.
 */
export function UnifiedVideoPlayer({
  src, title = "Community video", muted = true, referrerPolicy = "strict-origin-when-cross-origin", poster, captions = [],
  immersive = false, onPlayback, onError, onLoadedData, onDoubleClick, className = "", postKey, apiBase,
}: UnifiedVideoPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const playedRef = React.useRef(false);
  const playbackRevisionRef = React.useRef(0);
  const lastTouchRef = React.useRef(0);
  const [near, setNear] = React.useState(false);
  const [active, setActive] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [embedLoading, setEmbedLoading] = React.useState(false);
  const [embedFailed, setEmbedFailed] = React.useState(false);
  const [embedRetry, setEmbedRetry] = React.useState(0);
  const embedLoadTimerRef = React.useRef<number | undefined>(undefined);
  const [autoplayBlocked, setAutoplayBlocked] = React.useState(false);
  const [pageVisible, setPageVisible] = React.useState(true);
  const [resolvedSrc, setResolvedSrc] = React.useState<string | undefined>(undefined);
  const resolutionAttemptedRef = React.useRef("");
  const playbackSrc = resolvedSrc || src;
  const trustedEmbed = resolveTrustedVideoEmbed(playbackSrc, muted, window.location.origin);
  const embedded = !!trustedEmbed;
  const clearEmbedLoadTimer = () => {
    if (embedLoadTimerRef.current !== undefined) {
      window.clearTimeout(embedLoadTimerRef.current);
      embedLoadTimerRef.current = undefined;
    }
  };
  React.useEffect(() => {
    setResolvedSrc(undefined);
    resolutionAttemptedRef.current = "";
  }, [src]);
  React.useEffect(() => {
    if (!trustedEmbed || !near || !postKey || !apiBase || resolvedSrc) return;
    const key = src + "|" + postKey;
    if (resolutionAttemptedRef.current === key) return;
    resolutionAttemptedRef.current = key;
    const controller = new AbortController();
    let live = true, settled = false;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    void fetch(apiBase.replace(/\/+$/, "") + "/api/public/blogger-video?postKey=" + encodeURIComponent(postKey), {
      credentials: "omit", headers: { accept: "application/json" }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return null;
      return await response.json() as { videoUrl?: string; provider?: string; resolved?: boolean; playerMode?: string; rangeVerified?: boolean };
    }).then(data => {
      settled = true;
      if (!live || !data || data.provider !== "blogger" || data.resolved !== true || data.playerMode !== "native" || data.rangeVerified !== true || typeof data.videoUrl !== "string") return;
      try {
        const url = new URL(data.videoUrl), host = url.hostname.toLowerCase();
        const trustedHost = host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") || host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com");
        if (url.protocol === "https:" && trustedHost && !url.username && !url.password && !url.port && !url.hash && ([".mp4", ".m4v", ".webm", ".ogg", ".ogv"].some(extension => url.pathname.toLowerCase().endsWith(extension)) || url.pathname.toLowerCase().includes("/video/"))) setResolvedSrc(url.href);
      } catch { /* Retain Blogger native iframe on invalid resolution data. */ }
    }).catch(() => { if (live) settled = true; /* Retain Blogger native iframe when direct resolution is unavailable. */ })
      .finally(() => window.clearTimeout(timeout));
    return () => { live = false; controller.abort(); window.clearTimeout(timeout); if (!settled && resolutionAttemptedRef.current === key) resolutionAttemptedRef.current = ""; };
  }, [!!trustedEmbed, near, postKey, apiBase, src, resolvedSrc]);

  const handlePlay = () => {
    setAutoplayBlocked(false);
    if (!playedRef.current) {
      playedRef.current = true;
      onPlayback?.();
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLVideoElement>) => {
    if (event.pointerType !== "touch" || !onDoubleClick) return;
    const now = Date.now();
    if (now - lastTouchRef.current <= 300) {
      lastTouchRef.current = 0;
      onDoubleClick();
    } else lastTouchRef.current = now;
  };

  // Observe the actual rendered surface. Blogger's cross-origin player is an
  // iframe and therefore needs its own visibility target; native media uses video.
  React.useEffect(() => {
    playbackRevisionRef.current++;
    // A source transition first releases the previous decoder, then re-evaluates
    // visibility so a newly attached source is loaded only inside the preload window.
    setNear(false);
    setActive(false);
    setFailed(false);
    setAutoplayBlocked(false);
    const target: Element | null = trustedEmbed ? frameRef.current : videoRef.current;
    if (!target) return;
    const root = immersive ? target.closest<HTMLElement>(".short-video-feed") : null;
    if (typeof IntersectionObserver === "undefined") {
      // Older browsers still need viewport gating. Treating every mounted card as
      // active causes an entire long feed to autoplay at once.
      const measure = () => {
        const rect = target.getBoundingClientRect();
        const bounds = root?.getBoundingClientRect();
        const top = bounds ? Math.max(rect.top, bounds.top) : Math.max(rect.top, 0);
        const bottom = bounds ? Math.min(rect.bottom, bounds.bottom) : Math.min(rect.bottom, window.innerHeight);
        const rootTop = bounds?.top ?? 0;
        const rootBottom = bounds?.bottom ?? window.innerHeight;
        const rootHeight = bounds?.height || window.innerHeight;
        const height = Math.max(0, bottom - top);
        const visible = bottom > rootTop && top < rootBottom;
        const distance = rect.bottom >= rootTop - 700 && rect.top <= rootBottom + 700;
        setNear(distance);
        setActive(visible && height / Math.max(1, Math.min(rect.height, rootHeight)) >= 0.62);
      };
      const scrollTarget: HTMLElement | Window = root || window;
      measure();
      scrollTarget.addEventListener("scroll", measure, { passive: true });
      window.addEventListener("resize", measure);
      return () => {
        scrollTarget.removeEventListener("scroll", measure);
        window.removeEventListener("resize", measure);
        if (videoRef.current) { videoRef.current.pause(); videoRef.current.removeAttribute("src"); videoRef.current.load(); }
      };
    }
    const activeObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === target) {
          setActive(entry.isIntersecting && entry.intersectionRatio >= 0.62);
        }
      }
    }, { root, threshold: [0, 0.35, 0.62, 0.9] });
    const preloadObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === target) setNear(entry.isIntersecting);
      }
    }, { root, rootMargin: "700px 0px 700px 0px", threshold: 0.01 });
    activeObserver.observe(target);
    preloadObserver.observe(target);
    return () => {
      activeObserver.disconnect();
      preloadObserver.disconnect();
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute("src");
        videoRef.current.load();
      }
    };
  }, [playbackSrc, immersive, !!trustedEmbed]);

  React.useEffect(() => {
    if (!embedded || !active || !pageVisible) {
      clearEmbedLoadTimer();
      setEmbedLoading(false);
      return;
    }
    clearEmbedLoadTimer();
    setEmbedFailed(false);
    setEmbedLoading(true);
    embedLoadTimerRef.current = window.setTimeout(() => {
      embedLoadTimerRef.current = undefined;
      setEmbedLoading(false);
      setEmbedFailed(true);
    }, 15000);
    return clearEmbedLoadTimer;
  }, [embedded, active, pageVisible, playbackSrc, embedRetry]);

  React.useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === "visible");
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  const requestPlayback = React.useCallback(() => {
    const node = videoRef.current;
    if (!node || !active || !near || !pageVisible || failed) return;
    // Set the DOM properties as well as React props before requesting playback.
    // This is important on mobile browsers which gate autoplay on muted + inline.
    node.muted = muted;
    node.defaultMuted = muted;
    node.playsInline = true;
    node.setAttribute("referrerpolicy", "no-referrer");
    if (muted) node.setAttribute("muted", "");
    else node.removeAttribute("muted");
    node.setAttribute("playsinline", "");
    node.autoplay = true;
    const revision = ++playbackRevisionRef.current;
    try {
      const attempt = node.play();
      if (attempt && typeof attempt.catch === "function") {
        void attempt.catch(error => {
          if (revision === playbackRevisionRef.current && error?.name !== "AbortError") setAutoplayBlocked(true);
        });
      }
    } catch {
      if (revision === playbackRevisionRef.current) setAutoplayBlocked(true);
    }
  }, [active, near, pageVisible, failed, muted]);

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    if (active && near && pageVisible && !failed) {
      requestPlayback();
    } else {
      playbackRevisionRef.current++;
      node.autoplay = false;
      node.pause();
      if (!near && node.hasAttribute("src")) {
        node.removeAttribute("src");
        node.load();
      }
    }
  }, [active, near, pageVisible, failed, requestPlayback]);

  React.useEffect(() => {
    playbackRevisionRef.current++;
    setFailed(false);
    setAutoplayBlocked(false);
    playedRef.current = false;
    lastTouchRef.current = 0;
    setNear(false);
    setActive(false);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
  }, [src]);

  if (!src) return <div className="video-player-fallback" role="status">Video unavailable</div>;

  if (trustedEmbed) {
    return (
      <div ref={frameRef} className={["unified-video-embed", immersive ? "is-immersive" : ""].join(" ")}>
        {active && pageVisible && !embedFailed && <iframe key={embedRetry} src={trustedEmbed.url} title={title}
          loading="eager"
          referrerPolicy={referrerPolicy}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
          onLoad={() => { clearEmbedLoadTimer(); setEmbedLoading(false); setEmbedFailed(false); }}
          onError={() => { clearEmbedLoadTimer(); setEmbedLoading(false); setEmbedFailed(true); }} />}
        {embedLoading && active && pageVisible && !embedFailed && <div className="video-player-loading" role="status" aria-live="polite">Loading Blogger video…</div>}
        {embedFailed && <div className="video-player-status" role="alert"><span>Blogger native video is temporarily unavailable.</span><button type="button" onClick={() => { setEmbedFailed(false); setEmbedRetry(value => value + 1); }}>Retry video</button></div>}
        <a href={trustedEmbed.watchUrl} target="_blank" rel="noopener noreferrer">Open original Blogger video ↗</a>
      </div>
    );
  }

  return (
    <div className={["unified-video-surface", immersive ? "is-immersive" : ""].join(" ")}>
      <video
        ref={node => { videoRef.current = node; if (node) node.setAttribute("referrerpolicy", referrerPolicy); }}
        className={["unified-video-player", immersive ? "is-immersive" : "", className].filter(Boolean).join(" ")}
        src={near ? playbackSrc : undefined}
        poster={poster}
        title={title}
        aria-label={title}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
        autoPlay={active && near && !failed}
        muted={muted}
        playsInline
        loop
        controls
        preload={active ? "auto" : near ? "metadata" : "none"}
        disablePictureInPicture={false}
        onLoadStart={() => setLoading(true)}
        onWaiting={() => setLoading(true)}
        onStalled={() => setLoading(true)}
        onPlaying={() => setLoading(false)}
        onError={() => { setLoading(false); setFailed(true); setAutoplayBlocked(false); onError?.(); }}
        onLoadedData={() => { setLoading(false); setFailed(false); onLoadedData?.(); }}
        onCanPlay={() => { setLoading(false); requestPlayback(); }}
        onPlay={handlePlay}
        onPointerUp={handlePointerUp}
        onDoubleClick={event => { event.preventDefault(); onDoubleClick?.(); }}
      >
        {captions.slice(0, 8).map((track, index) => (
          <track key={track.src + ":" + index} kind={track.kind} src={track.src}
            srcLang={track.srclang} label={track.label} default={!!track.default} />
        ))}
      </video>
      {loading && active && near && !failed && <div className="video-player-loading" role="status" aria-live="polite">Loading video…</div>}
      {failed && <div className="video-player-status" role="alert"><span>This video could not be loaded.</span><button type="button" onClick={() => { const node = videoRef.current; if (!node) return; setFailed(false); setLoading(true); node.load(); node.muted = true; node.defaultMuted = true; void node.play().catch(() => setAutoplayBlocked(true)); }}>Try again</button></div>}
      {autoplayBlocked && active && !failed && (
        <button
          type="button"
          className="unified-video-autoplay-fallback"
          onClick={() => {
            const node = videoRef.current;
            if (!node) return;
            node.muted = true;
            node.defaultMuted = true;
            node.setAttribute("muted", "");
            node.setAttribute("playsinline", "");
            const revision = ++playbackRevisionRef.current;
            const attempt = node.play();
            if (attempt && typeof attempt.then === "function") {
              void attempt.then(() => {
                if (revision === playbackRevisionRef.current) setAutoplayBlocked(false);
              }).catch(() => {
                if (revision === playbackRevisionRef.current) setAutoplayBlocked(true);
              });
            }
          }}
          aria-label="Play video"
        >▶ Tap to play</button>
      )}
    </div>
  );
}
