import * as React from "react";
import type { VideoCaptionTrack } from "./blogger";
import { resolveTrustedVideoEmbed } from "./video-embed";

export type UnifiedVideoPlayerProps = {
  src: string;
  title?: string;
  muted?: boolean;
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
  src, title = "Community video", muted = true, poster, captions = [],
  immersive = false, onPlayback, onError, onLoadedData, onDoubleClick, className = "",
  postKey, apiBase,
}: UnifiedVideoPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const frameRef = React.useRef<HTMLDivElement | null>(null);
  const playedRef = React.useRef(false);
  const playbackRevisionRef = React.useRef(0);
  const lastTouchRef = React.useRef(0);
  const [near, setNear] = React.useState(false);
  const [active, setActive] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = React.useState(false);
  const [pageVisible, setPageVisible] = React.useState(true);
  const [resolvedMedia, setResolvedMedia] = React.useState<{postKey:string;url:string}|null>(null);
  const resolutionAttemptRef = React.useRef("");
  const playbackSrc = resolvedMedia && resolvedMedia.postKey === postKey ? resolvedMedia.url : src;
  const trustedEmbed = resolveTrustedVideoEmbed(playbackSrc, muted, window.location.origin);

  React.useEffect(() => {
    setResolvedMedia(null);
    resolutionAttemptRef.current = "";
  }, [src, postKey]);

  // Reels use this component directly, so resolve their tokenized Blogger
  // player here once its own visibility observer marks the card active.
  React.useEffect(() => {
    if (!trustedEmbed || !active || !postKey || !apiBase || resolutionAttemptRef.current === postKey) return;
    let live = true;
    const controller = new AbortController();
    void fetch(apiBase.replace(/\/+$/, "") + "/api/public/blogger-video?postKey=" + encodeURIComponent(postKey), {
      credentials: "omit", headers: { accept: "application/json" }, cache: "no-store", signal: controller.signal,
    }).then(async response => response.ok ? await response.json() as {
      provider?:string; resolved?:boolean; playerMode?:string; rangeVerified?:boolean; videoUrl?:string;
    } : null).then(data => {
      if (!live || data?.provider !== "blogger" || data.resolved !== true) return;
      resolutionAttemptRef.current = postKey;
      if (data.playerMode !== "native" || data.rangeVerified !== true || typeof data.videoUrl !== "string") return;
      try {
        const url = new URL(data.videoUrl), host = url.hostname.toLowerCase();
        const bloggerHost = host === "blogger.googleusercontent.com" || host.endsWith(".blogger.googleusercontent.com") ||
          host === "bp.blogspot.com" || host.endsWith(".bp.blogspot.com");
        const directPath = /\.(mp4|m4v|webm|ogg|ogv)$/i.test(url.pathname) || url.pathname.toLowerCase().includes("/video/");
        if (url.protocol === "https:" && bloggerHost && !url.username && !url.password && !url.port && !url.hash && directPath) {
          setResolvedMedia({ postKey, url: url.href });
        }
      } catch { /* Invalid provider URLs never replace the trusted native iframe. */ }
    }).catch(error => {
      if ((error as Error)?.name !== "AbortError") console.warn("Lazy Reels Blogger video resolution deferred", error instanceof Error ? error.name : "unknown");
    });
    return () => { live = false; controller.abort(); };
  }, [trustedEmbed, active, postKey, apiBase]);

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
  }, [src, immersive, !!trustedEmbed]);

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
        {active && pageVisible && <iframe src={trustedEmbed.url} title={title}
          loading="eager"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />}
        <a href={trustedEmbed.watchUrl} target="_blank" rel="noopener noreferrer">Open original Blogger video ↗</a>
      </div>
    );
  }

  return (
    <div className={["unified-video-surface", immersive ? "is-immersive" : ""].join(" ")}>
      <video
        ref={videoRef}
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
        onError={() => { setFailed(true); setAutoplayBlocked(false); onError?.(); }}
        onLoadedData={() => { setFailed(false); onLoadedData?.(); }}
        onCanPlay={requestPlayback}
        onPlay={handlePlay}
        onPointerUp={handlePointerUp}
        onDoubleClick={event => { event.preventDefault(); onDoubleClick?.(); }}
      >
        {captions.slice(0, 8).map((track, index) => (
          <track key={track.src + ":" + index} kind={track.kind} src={track.src}
            srcLang={track.srclang} label={track.label} default={!!track.default} />
        ))}
      </video>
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
