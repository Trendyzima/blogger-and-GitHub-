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
};

/**
 * One source-neutral HTML5 player for Blogger and origin-hosted ActivityPub media.
 * It never proxies bytes: the browser requests the validated source URL directly.
 */
export function UnifiedVideoPlayer({
  src, title = "Community video", muted = true, poster, captions = [],
  immersive = false, onPlayback, onError, onLoadedData, onDoubleClick, className = "",
}: UnifiedVideoPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const playedRef = React.useRef(false);
  const lastTouchRef = React.useRef(0);
  const handlePlay = () => { if (!playedRef.current) { playedRef.current = true; onPlayback?.(); } };
  const handlePointerUp = (event: React.PointerEvent<HTMLVideoElement>) => {
    if (event.pointerType !== "touch" || !onDoubleClick) return;
    const now = Date.now();
    if (now - lastTouchRef.current <= 300) { lastTouchRef.current = 0; onDoubleClick(); }
    else lastTouchRef.current = now;
  };
  const [near, setNear] = React.useState(false);
  const [active, setActive] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.setAttribute("referrerpolicy", "no-referrer");
    const root = immersive ? node.closest<HTMLElement>(".short-video-feed") : null;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      setActive(true);
      return () => node.pause();
    }
    const activeObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === node) setActive(entry.isIntersecting && entry.intersectionRatio >= 0.62);
      }
    }, { root, threshold: [0, 0.35, 0.62, 0.9] });
    const preloadObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.target === node) setNear(entry.isIntersecting);
    }, { root, rootMargin: "700px 0px 700px 0px", threshold: 0.01 });
    activeObserver.observe(node);
    preloadObserver.observe(node);
    return () => {
      activeObserver.disconnect();
      preloadObserver.disconnect();
      node.pause();
    };
  }, [src, immersive]);

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        node.pause();
      } else if (active && !failed) {
        node.muted = muted;
        void node.play().catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [active, muted, failed, src]);

  React.useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    if (active && document.visibilityState === "visible" && !failed) {
      node.muted = muted;
      void node.play().catch(() => undefined);
    } else node.pause();
  }, [active, muted, failed, src]);

  React.useEffect(() => {
    setFailed(false);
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
  const trustedEmbed = resolveTrustedVideoEmbed(src, muted, window.location.origin);
  if (trustedEmbed) {
    return (
      <div className={["unified-video-embed", immersive ? "is-immersive" : ""].join(" ")}>
        <iframe src={trustedEmbed.url} title={title} loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        <a href={trustedEmbed.watchUrl} target="_blank" rel="noopener noreferrer">Open original Blogger video ↗</a>
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      className={["unified-video-player", immersive ? "is-immersive" : "", className].filter(Boolean).join(" ")}
      src={near ? src : undefined}
      poster={poster}
      title={title}
      aria-label={title}
      style={{ width: "100%", height: "100%", objectFit: "cover" }}
      autoPlay={active}
      muted={muted}
      playsInline
      loop
      controls
      preload={active ? "auto" : near ? "metadata" : "none"}
      disablePictureInPicture={false}
      onError={() => { setFailed(true); onError?.(); }}
      onLoadedData={() => { setFailed(false); onLoadedData?.(); }}
      onPlay={handlePlay}
      onPointerUp={handlePointerUp}
      onDoubleClick={event => { event.preventDefault(); onDoubleClick?.(); }}
    >
      {captions.slice(0, 8).map((track, index) => (
        <track key={track.src + ":" + index} kind={track.kind} src={track.src}
          srcLang={track.srclang} label={track.label} default={!!track.default} />
      ))}
    </video>
  );
}
