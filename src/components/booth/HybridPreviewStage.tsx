import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import {
  DEFAULT_FRAMING,
  type CaptureSlotMedia,
  type FramingConfig,
  type TemplateConfig,
} from '../../types/photobooth';
import { getFramedMediaStyle } from '../../utils/framing';

interface HybridPreviewStageProps {
  template: TemplateConfig;
  slots: CaptureSlotMedia[];
  backgroundColor?: string | null;
  caption?: string;
  eventName?: string | null;
  brandName?: string;
  selectedSlotIndex?: number | null;
  onSelectSlot?: (index: number) => void;
  onChangeSlotFraming?: (
    index: number,
    mediaKind: 'photo' | 'video',
    framing: FramingConfig
  ) => void;
}

export const HybridPreviewStage: React.FC<HybridPreviewStageProps> = ({
  template,
  slots,
  backgroundColor,
  caption,
  eventName,
  brandName = 'Photobooth by Andra',
  selectedSlotIndex = null,
  onSelectSlot,
  onChangeSlotFraming,
}) => {
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);

  const dragStateRef = useRef<{
    slotIndex: number;
    mediaKind: 'photo' | 'video';
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    slotW: number;
    slotH: number;
    baseFraming: FramingConfig;
  } | null>(null);

  const bg = backgroundColor || template.backgroundColor;
  const isDarkBg = bg.toLowerCase() === '#25243a';
  const textColor = isDarkBg ? '#FAFAFC' : template.textColor;

  const maxSlotBottom = Math.max(...template.slots.map((s) => s.y + s.height));
  const footerCenterPct =
    ((maxSlotBottom + (template.canvasHeight - maxSlotBottom) / 2) /
      template.canvasHeight) *
    100;

  useEffect(() => {
    videoRefs.current.forEach((v) => {
      if (!v) return;
      v.muted = isMuted;
      if (isPlaying) {
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    });
  }, [isMuted, isPlaying, slots]);

  const handleReplay = () => {
    setIsPlaying(true);
    videoRefs.current.forEach((v) => {
      if (!v) return;
      v.currentTime = 0;
      v.play().catch(() => {});
    });
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    mediaKind: 'photo' | 'video',
    framing: FramingConfig
  ) => {
    onSelectSlot?.(idx);
    if (!onChangeSlotFraming) return;

    const rect = e.currentTarget.getBoundingClientRect();
    dragStateRef.current = {
      slotIndex: idx,
      mediaKind,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: framing.offsetX,
      origOffsetY: framing.offsetY,
      slotW: rect.width || 1,
      slotH: rect.height || 1,
      baseFraming: framing,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !onChangeSlotFraming) return;

    const dxPct = ((e.clientX - drag.startX) / drag.slotW) * 100;
    const dyPct = ((e.clientY - drag.startY) / drag.slotH) * 100;

    onChangeSlotFraming(drag.slotIndex, drag.mediaKind, {
      ...drag.baseFraming,
      offsetX: Math.max(-45, Math.min(45, Number((drag.origOffsetX + dxPct).toFixed(1)))),
      offsetY: Math.max(-45, Math.min(45, Number((drag.origOffsetY + dyPct).toFixed(1)))),
    });
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Live Proportional Template Stage */}
      <div
        className="relative w-auto max-w-full overflow-hidden rounded-2xl shadow-[0_18px_45px_-12px_rgba(37,36,58,0.28)] border border-[#25243A]/10"
        style={{
          height: 'min(62vh, 540px)',
          aspectRatio: `${template.canvasWidth} / ${template.canvasHeight}`,
          backgroundColor: bg,
        }}
      >
        {template.slots.map((slot, idx) => {
          const media = slots[idx];
          const useVideo =
            media?.selectedType === 'video' && Boolean(media.video);
          const mediaKind: 'photo' | 'video' = useVideo ? 'video' : 'photo';
          const activeFraming =
            (useVideo ? media?.videoFraming : media?.photoFraming) ||
            DEFAULT_FRAMING;
          const isSelected = selectedSlotIndex === idx;

          return (
            <div
              key={idx}
              onPointerDown={(e) =>
                handlePointerDown(e, idx, mediaKind, activeFraming)
              }
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`absolute overflow-hidden bg-[#25243A]/10 touch-none ${
                onChangeSlotFraming ? 'cursor-grab active:cursor-grabbing' : ''
              } ${
                isSelected
                  ? 'ring-3 ring-[#8B5CF6] z-10'
                  : ''
              }`}
              style={{
                left: `${(slot.x / template.canvasWidth) * 100}%`,
                top: `${(slot.y / template.canvasHeight) * 100}%`,
                width: `${(slot.width / template.canvasWidth) * 100}%`,
                height: `${(slot.height / template.canvasHeight) * 100}%`,
                borderRadius: `${slot.borderRadius}px`,
              }}
            >
              {useVideo && media?.video ? (
                <video
                  ref={(el) => {
                    videoRefs.current[idx] = el;
                  }}
                  src={media.video.url}
                  autoPlay
                  loop
                  muted={isMuted}
                  playsInline
                  className="pointer-events-none h-full w-full"
                  style={getFramedMediaStyle(activeFraming)}
                />
              ) : media?.photo ? (
                <img
                  src={media.photo.url}
                  alt={`Slot ${idx + 1}`}
                  draggable={false}
                  className="pointer-events-none h-full w-full select-none"
                  style={getFramedMediaStyle(activeFraming)}
                />
              ) : null}
            </div>
          );
        })}

        {/* Custom PNG/JPG Overlay */}
        {template.overlayImageUrl && (
          <img
            src={template.overlayImageUrl}
            alt="Template frame overlay"
            className="pointer-events-none absolute inset-0 h-full w-full object-fill z-20"
          />
        )}

        {/* Footer Text */}
        {(!template.overlayImageUrl || caption?.trim()) && (
          <div
            className="pointer-events-none absolute inset-x-0 -translate-y-1/2 px-3 text-center z-20"
            style={{ top: `${footerCenterPct}%` }}
          >
            <div
              className="truncate text-xs sm:text-sm font-extrabold tracking-tight"
              style={{ color: textColor }}
            >
              {caption?.trim() || eventName?.trim() || template.footerLabel}
            </div>
            {!template.overlayImageUrl && (
              <div
                className="truncate text-[9px] sm:text-[10px] font-semibold opacity-70"
                style={{ color: textColor }}
              >
                {brandName}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Playback Controls */}
      <div className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 shadow-sm border border-[#25243A]/10">
        <button
          type="button"
          onClick={() => setIsPlaying(!isPlaying)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#25243A] hover:bg-[#FAFAFC] cursor-pointer"
        >
          {isPlaying ? (
            <>
              <Pause className="h-3.5 w-3.5 text-[#8B5CF6]" /> Pause
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 text-[#8B5CF6]" /> Play
            </>
          )}
        </button>
        <button
          type="button"
          onClick={handleReplay}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#25243A] hover:bg-[#FAFAFC] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#FB7185]" /> Replay
        </button>
        <button
          type="button"
          onClick={() => setIsMuted(!isMuted)}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[#25243A] hover:bg-[#FAFAFC] cursor-pointer"
        >
          {isMuted ? (
            <>
              <VolumeX className="h-3.5 w-3.5 text-[#77768A]" /> Muted
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-[#8B5CF6]" /> Sound
            </>
          )}
        </button>
      </div>
    </div>
  );
};
