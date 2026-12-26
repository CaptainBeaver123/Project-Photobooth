import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Maximize2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  MediaFullscreenLightbox,
  type LightboxVideoState,
} from '../../components/booth/MediaFullscreenLightbox';
import { useBooth } from '../../context/BoothContext';
import { loopVideoClip } from '../../utils/videoRecorder';

export const SessionReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    settings,
    selectedTemplate,
    captureSlots,
    setCaptureSlots,
    setRetakeSlotIndex,
  } = useBooth();

  const loopedVideoIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const toLoop = captureSlots.filter(
      (s) => s.video?.blob && !loopedVideoIdsRef.current.has(s.video.id)
    );
    if (toLoop.length === 0) return;

    toLoop.forEach((slot) => {
      const origVideo = slot.video!;
      loopedVideoIdsRef.current.add(origVideo.id);
      loopVideoClip(
        {
          blob: origVideo.blob!,
          url: origVideo.url,
          mimeType: origVideo.mimeType,
          duration: origVideo.duration || 5,
          width: origVideo.width || 1280,
          height: origVideo.height || 720,
          size: origVideo.size || origVideo.blob!.size,
        },
        3
      )
        .then((looped) => {
          if (cancelled) return;
          setCaptureSlots((prev) =>
            prev.map((s) => {
              if (s.id !== slot.id || s.video?.id !== origVideo.id) return s;
              return {
                ...s,
                video: {
                  ...origVideo,
                  url: looped.url,
                  blob: looped.blob,
                  mimeType: looped.mimeType,
                  duration: looped.duration,
                  width: looped.width,
                  height: looped.height,
                  size: looped.size,
                },
              };
            })
          );
        })
        .catch(() => {
          // Keep original clip if looping fails
        });
    });

    return () => {
      cancelled = true;
    };
  }, [captureSlots, setCaptureSlots]);

  const [retakeConfirmIdx, setRetakeConfirmIdx] = useState<number | null>(null);
  const [previewModeBySlot, setPreviewModeBySlot] = useState<
    Record<number, 'photo' | 'video'>
  >({});
  const [lightboxState, setLightboxState] = useState<{
    slotIdx: number;
    mode: 'photo' | 'video';
    src: string;
    initialVideoState?: LightboxVideoState;
  } | null>(null);

  const inlineVideoRefs = useRef<Record<number, HTMLVideoElement | null>>({});

  const openLightbox = (slotIdx: number, mode: 'photo' | 'video', src: string) => {
    let initialVideoState: LightboxVideoState | undefined;
    if (mode === 'video') {
      const videoEl = inlineVideoRefs.current[slotIdx];
      if (videoEl) {
        initialVideoState = {
          currentTime: videoEl.currentTime,
          muted: videoEl.muted,
          isPlaying: !videoEl.paused,
        };
        videoEl.pause();
      }
    }
    setLightboxState({ slotIdx, mode, src, initialVideoState });
  };

  const handleCloseLightbox = (finalVideoState?: LightboxVideoState) => {
    const current = lightboxState;
    setLightboxState(null);
    if (current && current.mode === 'video' && finalVideoState) {
      const videoEl = inlineVideoRefs.current[current.slotIdx];
      if (videoEl) {
        videoEl.muted = finalVideoState.muted;
        if (Number.isFinite(finalVideoState.currentTime)) {
          videoEl.currentTime = Math.min(
            finalVideoState.currentTime,
            Number.isFinite(videoEl.duration) ? videoEl.duration : finalVideoState.currentTime
          );
        }
        if (finalVideoState.isPlaying) {
          videoEl.play().catch(() => {
            // ignore autoplay errors
          });
        } else {
          videoEl.pause();
        }
      }
    }
  };

  if (captureSlots.length === 0) {
    return (
      <PastelBackdrop>
        <Navbar brandName={settings.brandName} />
        <main className="mx-auto flex flex-1 flex-col items-center justify-center px-4 text-center">
          <Card className="max-w-md">
            <h1 className="text-xl font-bold text-[#25243A]">
              No Captured Moments Yet
            </h1>
            <p className="mt-2 text-sm text-[#77768A]">
              Complete a photobooth capture session first to review your photos and video clips.
            </p>
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => navigate('/booth/capture')}
              iconLeft={<Camera className="h-4 w-4" />}
            >
              Go to Camera
            </Button>
          </Card>
        </main>
      </PastelBackdrop>
    );
  }

  const handleConfirmRetake = () => {
    if (retakeConfirmIdx === null) return;
    setRetakeSlotIndex(retakeConfirmIdx);
    setRetakeConfirmIdx(null);
    navigate('/booth/capture');
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Session Review
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Review Your Captured Moments
            </h1>
            <p className="text-sm text-[#77768A]">
              Check every photo and video clip below. You can retake any individual slot before generating your final output.
            </p>
          </div>

          <Button
            variant="primary"
            size="lg"
            onClick={() => navigate('/booth/preview')}
            iconRight={<ArrowRight className="h-4 w-4" />}
          >
            Continue to Output Selection
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: selectedTemplate.photoCount }).map((_, idx) => {
            const slot = captureSlots[idx];
            const activeView = previewModeBySlot[idx] || 'photo';
            const hasPhoto = Boolean(slot?.photo);
            const hasVideo = Boolean(slot?.video);

            return (
              <Card key={idx} padding="sm" className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-extrabold text-[#25243A]">
                    Slot #{idx + 1}
                  </span>
                  {slot ? (
                    <Badge variant="mint" className="text-[10px] px-2 py-0.5">
                      <CheckCircle2 className="h-3 w-3" /> Captured
                    </Badge>
                  ) : (
                    <Badge variant="neutral" className="text-[10px] px-2 py-0.5">
                      Empty
                    </Badge>
                  )}
                </div>

                {/* Media Viewer */}
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#25243A]/8 border border-[#25243A]/10 group">
                  {activeView === 'video' && hasVideo ? (
                    <video
                      ref={(el) => {
                        inlineVideoRefs.current[idx] = el;
                      }}
                      src={slot.video!.url}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : hasPhoto ? (
                    <img
                      src={slot.photo!.url}
                      alt={`Slot ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#77768A]">
                      No media
                    </div>
                  )}

                  {((activeView === 'video' && hasVideo) || hasPhoto) && (
                    <button
                      type="button"
                      onClick={() => {
                        const isVideoMode = activeView === 'video' && hasVideo;
                        const mediaSrc = isVideoMode
                          ? slot.video!.url
                          : slot.photo!.url;
                        openLightbox(idx, isVideoMode ? 'video' : 'photo', mediaSrc);
                      }}
                      aria-label={`Open Slot #${idx + 1} in fullscreen`}
                      title="Open fullscreen"
                      className="absolute top-2 right-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white/95 backdrop-blur-sm border border-white/20 transition-all hover:bg-black/75 hover:scale-105 cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Toggle Photo / Video Preview + Retake */}
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-full bg-[#FAFAFC] p-0.5 border border-[#25243A]/10">
                    <button
                      type="button"
                      disabled={!hasPhoto}
                      onClick={() =>
                        setPreviewModeBySlot((p) => ({ ...p, [idx]: 'photo' }))
                      }
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-40 ${
                        activeView === 'photo'
                          ? 'bg-[#25243A] text-white'
                          : 'text-[#77768A]'
                      }`}
                    >
                      <ImageIcon className="h-3 w-3" /> Photo
                    </button>
                    <button
                      type="button"
                      disabled={!hasVideo}
                      onClick={() =>
                        setPreviewModeBySlot((p) => ({ ...p, [idx]: 'video' }))
                      }
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer disabled:opacity-40 ${
                        activeView === 'video'
                          ? 'bg-[#FB7185] text-white'
                          : 'text-[#77768A]'
                      }`}
                    >
                      <Film className="h-3 w-3" /> Video
                    </button>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRetakeConfirmIdx(idx)}
                    iconLeft={<RotateCcw className="h-3 w-3" />}
                  >
                    Retake
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </main>

      <ConfirmDialog
        open={retakeConfirmIdx !== null}
        onClose={() => setRetakeConfirmIdx(null)}
        onConfirm={handleConfirmRetake}
        title={`Retake Slot #${(retakeConfirmIdx ?? 0) + 1}?`}
        message="Your existing photo and video for this slot will be kept safely until the new capture succeeds."
        confirmLabel="Retake This Slot"
      />

      {lightboxState && (
        <MediaFullscreenLightbox
          key={`${lightboxState.slotIdx}-${lightboxState.mode}`}
          open
          slotNumber={lightboxState.slotIdx + 1}
          mode={lightboxState.mode}
          src={lightboxState.src}
          initialVideoState={lightboxState.initialVideoState}
          onClose={handleCloseLightbox}
        />
      )}
    </PastelBackdrop>
  );
};
