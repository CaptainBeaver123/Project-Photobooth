import React, { useEffect, useRef } from 'react';
import type { PhotoSlot } from '../../types/photobooth';

interface SplitViewCameraPanelProps {
  liveStream: MediaStream | null;
  activeSlot: PhotoSlot;
  activeSlotNumber: number;
  mirrorPreview: boolean;
  previewBrightness: number;
  countdownValue: number | null;
  showFlash: boolean;
}

/**
 * Displays the full uncropped live camera feed (16:9) with an accurate,
 * real-time crop guide overlay matching the active template slot's aspect ratio.
 */
export const SplitViewCameraPanel: React.FC<SplitViewCameraPanelProps> = ({
  liveStream,
  activeSlot,
  activeSlotNumber,
  mirrorPreview,
  previewBrightness,
  countdownValue,
  showFlash,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !liveStream) return;
    if (vid.srcObject !== liveStream) {
      vid.srcObject = liveStream;
    }
    vid.play().catch(() => {});
  }, [liveStream]);

  // Compute exact centered crop guide matching drawFramedMedia cover logic inside a 16:9 camera feed
  const camAspect = 16 / 9;
  const slotAspect = activeSlot.width / Math.max(1, activeSlot.height);

  let cropWidthPct = 100;
  let cropHeightPct = 100;
  if (slotAspect < camAspect) {
    // Slot is taller/narrower than 16:9 -> crop left & right
    cropWidthPct = (slotAspect / camAspect) * 100;
  } else if (slotAspect > camAspect) {
    // Slot is wider than 16:9 -> crop top & bottom
    cropHeightPct = (camAspect / slotAspect) * 100;
  }

  const cropLeftPct = (100 - cropWidthPct) / 2;
  const cropTopPct = (100 - cropHeightPct) / 2;

  return (
    <div className="relative flex h-full w-full items-center justify-center p-4">
      <div className="relative w-full max-w-full overflow-hidden rounded-2xl bg-black shadow-2xl border border-white/15 aspect-video max-h-[84vh]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ filter: `brightness(${previewBrightness})` }}
          className={`h-full w-full object-contain ${mirrorPreview ? '-scale-x-100' : ''}`}
        />

        {/* Real-time accurate crop guide overlay (dims area outside active slot crop) */}
        <div
          className="pointer-events-none absolute border-2 border-[#FDE68A] shadow-[0_0_0_9999px_rgba(0,0,0,0.52)] transition-all duration-200"
          style={{
            left: `${cropLeftPct}%`,
            top: `${cropTopPct}%`,
            width: `${cropWidthPct}%`,
            height: `${cropHeightPct}%`,
            borderRadius: activeSlot.borderRadius > 0 ? '8px' : '0px',
          }}
        >
          <span className="absolute top-2 left-2 rounded-full bg-[#FDE68A] px-2.5 py-0.5 text-[10px] font-extrabold text-[#25243A] shadow-sm">
            CROP GUIDE · POSE #{activeSlotNumber}
          </span>
        </div>

        {/* Countdown overlay */}
        {countdownValue !== null && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              key={countdownValue}
              className="text-8xl sm:text-[9rem] leading-none font-black select-none"
              style={{
                color: 'transparent',
                WebkitTextStroke: '3px #FDE68A',
                textShadow: '0 8px 32px rgba(0, 0, 0, 0.45)',
              }}
            >
              {countdownValue}
            </span>
          </div>
        )}

        {showFlash && (
          <div className="pointer-events-none absolute inset-0 bg-white animate-flash" />
        )}
      </div>
    </div>
  );
};
