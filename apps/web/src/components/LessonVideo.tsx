import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export type LessonVideoHandle = {
  play: () => void;
  pause: () => void;
  seek: (sec: number) => void;
  getCurrentTime: () => number;
};

type Props = {
  src: string;
  durationHintSec: number;
  onTime: (sec: number, meta: { seeking: boolean }) => void;
  onPlayState?: (playing: boolean) => void;
};

/**
 * HTML5 video with a synthetic scrubber fallback when the file is missing.
 * Board FEN changes must never remount this element.
 * Do not unmount the <video> on mid-stream errors — that looks like a black/dead page.
 */
export const LessonVideo = forwardRef<LessonVideoHandle, Props>(function LessonVideo(
  { src, durationHintSec, onTime, onPlayState },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onTimeRef = useRef(onTime);
  const onPlayStateRef = useRef(onPlayState);
  onTimeRef.current = onTime;
  onPlayStateRef.current = onPlayState;

  const [fileMissing, setFileMissing] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [synthetic, setSynthetic] = useState(0);
  const [playingSynth, setPlayingSynth] = useState(false);
  const seekingRef = useRef(false);

  useImperativeHandle(ref, () => ({
    play() {
      if (!fileMissing && videoRef.current) {
        void videoRef.current.play().catch(() => undefined);
        return;
      }
      setPlayingSynth(true);
      onPlayStateRef.current?.(true);
    },
    pause() {
      if (!fileMissing && videoRef.current) {
        videoRef.current.pause();
        return;
      }
      setPlayingSynth(false);
      onPlayStateRef.current?.(false);
    },
    seek(sec: number) {
      if (!fileMissing && videoRef.current) {
        seekingRef.current = true;
        videoRef.current.currentTime = sec;
        return;
      }
      const next = Math.max(0, Math.min(durationHintSec, sec));
      setSynthetic(next);
      onTimeRef.current(next, { seeking: true });
    },
    getCurrentTime() {
      if (!fileMissing && videoRef.current) return videoRef.current.currentTime;
      return synthetic;
    },
  }));

  // Local/same-origin assets: HEAD probe (404 → synthetic scrubber).
  // Cross-origin CDN URLs skip fetch — browsers block HEAD without bucket CORS,
  // and a failed probe must not tear down a working <video>.
  useEffect(() => {
    let cancelled = false;
    setFileMissing(false);
    setMediaReady(false);
    setStreamError(null);
    const absolute = /^https?:\/\//i.test(src);
    if (absolute) return;
    fetch(src, { method: "HEAD" })
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) setFileMissing(true);
      })
      .catch(() => {
        if (!cancelled) setFileMissing(true);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    if (!playingSynth || !fileMissing) return;
    const id = window.setInterval(() => {
      setSynthetic((t) => {
        const next = Math.min(durationHintSec, t + 0.25);
        onTimeRef.current(next, { seeking: false });
        if (next >= durationHintSec) {
          setPlayingSynth(false);
          onPlayStateRef.current?.(false);
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [playingSynth, fileMissing, durationHintSec]);

  if (fileMissing) {
    return (
      <div className="lesson-video lesson-video-placeholder">
        <p className="lesson-video-placeholder-title">No lesson video file yet</p>
        <p className="lesson-video-placeholder-body">
          Add an MP4 under <code>web/public</code> (served as <code>{src}</code>).
          Until then, use the scrubber below to test board sync.
        </p>
        <label className="lesson-scrubber">
          <span>
            Time {synthetic.toFixed(1)}s / {durationHintSec}s
          </span>
          <input
            type="range"
            min={0}
            max={durationHintSec}
            step={0.1}
            value={synthetic}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSynthetic(v);
              onTimeRef.current(v, { seeking: true });
            }}
          />
        </label>
        <div className="lesson-video-actions">
          <button
            type="button"
            className="home-cta"
            onClick={() => {
              setPlayingSynth((p) => {
                const next = !p;
                onPlayStateRef.current?.(next);
                return next;
              });
            }}
          >
            {playingSynth ? "Pause" : "Play"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lesson-video">
      <video
        ref={videoRef}
        className="lesson-video-el"
        src={src}
        controls
        playsInline
        preload="auto"
        onLoadedMetadata={() => setMediaReady(true)}
        onCanPlay={() => {
          setMediaReady(true);
          setStreamError(null);
        }}
        onError={() => {
          // Keep the element mounted; show a banner instead of tearing down playback UI.
          setStreamError("Video hit a playback error (large file / buffer). Try pause, wait a moment, then play again.");
        }}
        onStalled={() => {
          setStreamError("Video stalled buffering…");
        }}
        onWaiting={() => {
          setStreamError("Buffering…");
        }}
        onPlaying={() => {
          setStreamError(null);
          onPlayStateRef.current?.(true);
        }}
        onPlay={() => onPlayStateRef.current?.(true)}
        onPause={() => onPlayStateRef.current?.(false)}
        onSeeking={() => {
          seekingRef.current = true;
        }}
        onSeeked={(e) => {
          seekingRef.current = false;
          onTimeRef.current(e.currentTarget.currentTime, { seeking: true });
        }}
        onTimeUpdate={(e) => {
          onTimeRef.current(e.currentTarget.currentTime, { seeking: seekingRef.current });
        }}
      />
      {!mediaReady && <p className="lesson-video-loading muted">Loading video…</p>}
      {streamError && <p className="lesson-video-loading muted">{streamError}</p>}
    </div>
  );
});
