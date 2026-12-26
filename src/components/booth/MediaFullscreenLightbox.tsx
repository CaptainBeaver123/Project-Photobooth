import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Film,
  Image as ImageIcon,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

export interface LightboxVideoState {
  currentTime: number;
  muted: boolean;
  isPlaying: boolean;
}

interface MediaFullscreenLightboxProps {
  open: boolean;
  slotNumber: number;
  mode: 'photo' | 'video';
  src: string;
  initialVideoState?: LightboxVideoState;
  onClose: (finalVideoState?: LightboxVideoState) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const BUTTON_ZOOM_STEP = 0.5;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function getTouchDistance(t1: React.Touch, t2: React.Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export const MediaFullscreenLightbox: React.FC<MediaFullscreenLightboxProps> = ({
  open,
  slotNumber,
  mode,
  src,
  initialVideoState,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const [isPlaying, setIsPlaying] = useState(initialVideoState?.isPlaying ?? true);
  const [isMuted, setIsMuted] = useState(initialVideoState?.muted ?? true);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const scaleRef = useRef(scale);
  const panRef = useRef(pan);
  const closingRef = useRef(false);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  const clampPan = useCallback((nextX: number, nextY: number, targetScale: number) => {
    if (targetScale <= MIN_ZOOM) return { x: 0, y: 0 };
    const stage = stageRef.current;
    if (!stage) return { x: nextX, y: nextY };
    const rect = stage.getBoundingClientRect();
    const maxPanX = (rect.width * (targetScale - 1)) / 2;
    const maxPanY = (rect.height * (targetScale - 1)) / 2;
    return {
      x: clamp(nextX, -maxPanX, maxPanX),
      y: clamp(nextY, -maxPanY, maxPanY),
    };
  }, []);

  const applyZoom = useCallback(
    (nextScale: number, anchorClientX?: number, anchorClientY?: number) => {
      const clampedScale = Math.round(clamp(nextScale, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
      const prevScale = scaleRef.current;
      const prevPan = panRef.current;

      if (clampedScale <= MIN_ZOOM) {
        setScale(MIN_ZOOM);
        setPan({ x: 0, y: 0 });
        return;
      }

      if (
        anchorClientX !== undefined &&
        anchorClientY !== undefined &&
        stageRef.current &&
        prevScale !== clampedScale
      ) {
        const rect = stageRef.current.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const offsetX = anchorClientX - centerX;
        const offsetY = anchorClientY - centerY;
        const ratio = clampedScale / prevScale;
        const nextPanX = offsetX - (offsetX - prevPan.x) * ratio;
        const nextPanY = offsetY - (offsetY - prevPan.y) * ratio;
        setScale(clampedScale);
        setPan(clampPan(nextPanX, nextPanY, clampedScale));
        return;
      }

      const ratio = prevScale > 0 ? clampedScale / prevScale : 1;
      setScale(clampedScale);
      setPan(clampPan(prevPan.x * ratio, prevPan.y * ratio, clampedScale));
    },
    [clampPan]
  );

  const resetZoom = useCallback(() => {
    setScale(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;

    let finalVideoState: LightboxVideoState | undefined;
    if (mode === 'video' && videoRef.current) {
      finalVideoState = {
        currentTime: videoRef.current.currentTime,
        muted: videoRef.current.muted,
        isPlaying: !videoRef.current.paused,
      };
    }

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {
        // Ignore exitFullscreen errors in restricted webviews
      });
    }

    onClose(finalVideoState);
  }, [mode, onClose]);

  // Reset zoom/pan & enter native fullscreen (with fixed overlay fallback) when opened
  useEffect(() => {
    if (!open) return;
    closingRef.current = false;

    const el = containerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {
        // Automatic fallback to fixed inset-0 overlay when Fullscreen API is unavailable/blocked
      });
    }

    const onFullscreenChange = () => {
      if (!document.fullscreenElement && !closingRef.current) {
        handleClose();
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [handleClose, open]);

  // Keyboard shortcuts: +, =, -, 0, Esc
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        applyZoom(scaleRef.current + BUTTON_ZOOM_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyZoom(scaleRef.current - BUTTON_ZOOM_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyZoom, handleClose, open, resetZoom]);

  // Non-passive mouse wheel zoom handler
  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = -e.deltaY * 0.002;
      applyZoom(scaleRef.current + delta * Math.max(1, scaleRef.current * 0.6), e.clientX, e.clientY);
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [applyZoom, open]);

  // Prevent background scrolling while lightbox is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Pointer drag panning
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || scaleRef.current <= MIN_ZOOM) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    setPan(clampPan(drag.panX + dx, drag.panY + dy, scaleRef.current));
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setIsDragging(false);
  };

  // Touch pinch-to-zoom & double-tap toggle
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartRef.current = {
        distance: getTouchDistance(e.touches[0], e.touches[1]),
        scale: scaleRef.current,
      };
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        const touch = e.touches[0];
        if (scaleRef.current > MIN_ZOOM) {
          resetZoom();
        } else {
          applyZoom(2, touch.clientX, touch.clientY);
        }
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      e.preventDefault();
      const currentDist = getTouchDistance(e.touches[0], e.touches[1]);
      if (pinchStartRef.current.distance > 0) {
        const ratio = currentDist / pinchStartRef.current.distance;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        applyZoom(pinchStartRef.current.scale * ratio, midX, midY);
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scaleRef.current > MIN_ZOOM) {
      resetZoom();
    } else {
      applyZoom(2, e.clientX, e.clientY);
    }
  };

  const handleVideoLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video || !initialVideoState) return;
    if (
      Number.isFinite(initialVideoState.currentTime) &&
      initialVideoState.currentTime > 0
    ) {
      video.currentTime = Math.min(
        initialVideoState.currentTime,
        Number.isFinite(video.duration) ? video.duration : initialVideoState.currentTime
      );
    }
    video.muted = initialVideoState.muted;
    setIsMuted(initialVideoState.muted);

    if (initialVideoState.isPlaying) {
      video.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const togglePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  if (!open) return null;

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Slot #${slotNumber} Fullscreen Viewer`}
      className="fixed inset-0 z-50 flex flex-col bg-[#141320]/96 backdrop-blur-md select-none"
    >
      {/* Top Floating Bar */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-4 sm:px-6 bg-gradient-to-b from-black/60 to-transparent pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full bg-black/50 px-3.5 py-2 border border-white/15 backdrop-blur-md">
          <span className="text-sm font-extrabold text-white">
            Slot #{slotNumber}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              mode === 'video'
                ? 'bg-[#FB7185] text-white'
                : 'bg-[#A78BFA]/25 text-[#EDE9FE] border border-[#A78BFA]/40'
            }`}
          >
            {mode === 'video' ? (
              <>
                <Film className="h-3 w-3" /> Video
              </>
            ) : (
              <>
                <ImageIcon className="h-3 w-3" /> Photo
              </>
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close fullscreen viewer"
          className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white border border-white/15 backdrop-blur-md transition-colors hover:bg-white/20 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Interactive Media Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={handleDoubleClick}
        className={`relative flex flex-1 items-center justify-center overflow-hidden p-4 sm:p-10 touch-none ${
          scale > MIN_ZOOM
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-zoom-in'
        }`}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 160ms ease-out',
          }}
          className="flex h-full w-full items-center justify-center"
        >
          {mode === 'video' ? (
            <video
              ref={videoRef}
              src={src}
              autoPlay
              loop
              muted={isMuted}
              playsInline
              onLoadedMetadata={handleVideoLoadedMetadata}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl pointer-events-none"
            />
          ) : (
            <img
              src={src}
              alt={`Slot ${slotNumber}`}
              draggable={false}
              className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl pointer-events-none"
            />
          )}
        </div>
      </div>

      {/* Bottom Floating Pill HUD */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4">
        <div className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full bg-black/60 px-3 py-2 text-white border border-white/15 shadow-2xl backdrop-blur-md">
          <button
            type="button"
            disabled={scale <= MIN_ZOOM}
            onClick={() => applyZoom(scale - BUTTON_ZOOM_STEP)}
            aria-label="Zoom out"
            title="Zoom out (-)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="h-4 w-4" />
          </button>

          <span className="min-w-[52px] text-center text-xs font-bold tabular-nums text-white/95">
            {zoomPercent}%
          </span>

          <button
            type="button"
            disabled={scale >= MAX_ZOOM}
            onClick={() => applyZoom(scale + BUTTON_ZOOM_STEP)}
            aria-label="Zoom in"
            title="Zoom in (+)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={resetZoom}
            aria-label="Reset zoom"
            title="Reset / Fit (0)"
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-bold transition-colors hover:bg-white/20 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>1x</span>
          </button>

          {mode === 'video' && (
            <>
              <div className="mx-1 h-5 w-px bg-white/20" />

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pause video' : 'Play video'}
                title={isPlaying ? 'Pause' : 'Play'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                title={isMuted ? 'Unmute' : 'Mute'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 cursor-pointer"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
