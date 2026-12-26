import React, { useEffect, useRef } from 'react';
import { Camera } from 'lucide-react';
import type {
  CaptureSlotMedia,
  FramingConfig,
  TemplateConfig,
} from '../../types/photobooth';
import { getFramedMediaStyle } from '../../utils/framing';

interface LiveTemplateStageProps {
  template: TemplateConfig;
  slots: CaptureSlotMedia[];
  activeSlotIndex: number;
  liveStream: MediaStream | null;
  liveFraming: FramingConfig;
  countdownValue: number | null;
  showFlash: boolean;
  brandName?: string;
  fullScreen?: boolean;
}

export const LiveTemplateStage: React.FC<LiveTemplateStageProps> = ({
  template,
  slots,
  activeSlotIndex,
  liveStream,
  liveFraming,
  countdownValue,
  showFlash,
  brandName = 'Photobooth by Encang',
  fullScreen = false,
}) => {
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = activeVideoRef.current;
    if (!vid || !liveStream) return;
    if (vid.srcObject !== liveStream) {
      vid.srcObject = liveStream;
    }
    vid.play().catch(() => {});
  }, [liveStream, activeSlotIndex]);

  const isDarkBg = template.backgroundColor.toLowerCase() === '#25243a';
  const textColor = isDarkBg ? '#FAFAFC' : template.textColor;

  const maxSlotBottom = Math.max(...template.slots.map((s) => s.y + s.height));
  const footerCenterPct =
    ((maxSlotBottom + (template.canvasHeight - maxSlotBottom) / 2) /
      template.canvasHeight) *
    100;

  return (
    <div className="flex w-full items-center justify-center">
      <div
        className="relative w-auto max-w-full overflow-hidden rounded-2xl shadow-[0_24px_60px_-14px_rgba(37,36,58,0.32)] border border-[#25243A]/10"
        style={{
          height: fullScreen ? 'min(84vh, 920px)' : 'min(68vh, 580px)',
          aspectRatio: `${template.canvasWidth} / ${template.canvasHeight}`,
          backgroundColor: template.backgroundColor,
        }}
      >
        {template.slots.map((slot, idx) => {
          const captured = slots[idx];
          const isActive = idx === activeSlotIndex;

          return (
            <div
              key={idx}
              className={`absolute overflow-hidden transition-all duration-200 ${
                isActive
                  ? 'ring-3 ring-[#8B5CF6] shadow-[0_0_0_4px_rgba(139,92,246,0.2)] bg-[#25243A]'
                  : captured
                  ? 'bg-[#25243A]'
                  : 'bg-[#25243A]/6 border border-dashed border-[#25243A]/20'
              }`}
              style={{
                left: `${(slot.x / template.canvasWidth) * 100}%`,
                top: `${(slot.y / template.canvasHeight) * 100}%`,
                width: `${(slot.width / template.canvasWidth) * 100}%`,
                height: `${(slot.height / template.canvasHeight) * 100}%`,
                borderRadius: `${slot.borderRadius}px`,
              }}
            >
              {isActive ? (
                <>
                  <video
                    ref={activeVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full"
                    style={getFramedMediaStyle(liveFraming)}
                  />

                  {/* Countdown inside active slot */}
                  {countdownValue !== null && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#25243A]/25 backdrop-blur-[1px]">
                      <div className="flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full bg-white/95 text-3xl sm:text-4xl font-extrabold text-[#25243A] shadow-xl border-3 border-[#A78BFA]">
                        {countdownValue}
                      </div>
                    </div>
                  )}

                  {/* Flash inside active slot */}
                  {showFlash && (
                    <div className="pointer-events-none absolute inset-0 bg-white animate-flash" />
                  )}

                  {/* Active slot pill */}
                  <div className="absolute top-1.5 left-1.5 rounded-full bg-[#8B5CF6] px-2 py-0.5 text-[9px] font-bold text-white shadow-xs">
                    LIVE #{idx + 1}
                  </div>
                </>
              ) : captured?.photo ? (
                <img
                  src={captured.photo.url}
                  alt={`Captured slot ${idx + 1}`}
                  className="h-full w-full"
                  style={getFramedMediaStyle(captured.photoFraming)}
                />
              ) : captured?.video ? (
                <video
                  src={captured.video.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="h-full w-full"
                  style={getFramedMediaStyle(captured.videoFraming)}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#77768A]">
                  <Camera className="h-4 w-4 opacity-50" />
                  <span className="text-[10px] font-bold">Pose #{idx + 1}</span>
                </div>
              )}
            </div>
          );
        })}

        {/* Custom PNG/JPG Overlay */}
        {template.overlayImageUrl && (
          <img
            src={template.overlayImageUrl}
            alt="Template overlay"
            className="pointer-events-none absolute inset-0 h-full w-full object-fill"
          />
        )}

        {/* Footer Text */}
        {!template.overlayImageUrl && (
          <div
            className="pointer-events-none absolute inset-x-0 -translate-y-1/2 px-3 text-center"
            style={{ top: `${footerCenterPct}%` }}
          >
            <div
              className="truncate text-xs sm:text-sm font-extrabold tracking-tight"
              style={{ color: textColor }}
            >
              {template.footerLabel}
            </div>
            <div
              className="truncate text-[9px] sm:text-[10px] font-semibold opacity-70"
              style={{ color: textColor }}
            >
              {brandName}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
