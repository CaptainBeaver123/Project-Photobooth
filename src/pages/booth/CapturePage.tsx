import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { LiveTemplateStage } from '../../components/booth/LiveTemplateStage';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { playCountdownBeep, playShutterSound } from '../../utils/sound';
import { MirrorAwareClipRecorder } from '../../utils/videoRecorder';
import {
  DEFAULT_FRAMING,
  type CaptureSlotMedia,
  type MediaAsset,
} from '../../types/photobooth';

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    settings,
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    countdownSeconds,
    soundMuted,
    selectedTemplate,
    captureSlots,
    setCaptureSlots,
  } = useBooth();

  const { videoRef, stream, status, errorMessage, startCamera, captureFrame } =
    useCamera({
      deviceId: selectedDeviceId,
      onDeviceChange: setSelectedDeviceId,
    });

  const requiredCount = selectedTemplate.photoCount;

  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [showFlash, setShowFlash] = useState(false);

  const timerRef = useRef<number | null>(null);
  const isSequenceActiveRef = useRef(false);
  const recorderRef = useRef<MirrorAwareClipRecorder>(new MirrorAwareClipRecorder());

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current.cancel();
    isSequenceActiveRef.current = false;
    setIsCapturing(false);
    setCountdownValue(null);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const activeSlotIndex = Math.min(captureSlots.length, requiredCount - 1);

  const saveSlotResult = useCallback(
    (photoAsset?: MediaAsset, videoAsset?: MediaAsset) => {
      const now = new Date().toISOString();
      setCaptureSlots((prev) => {
        if (prev.length >= requiredCount) return prev;
        const slotEntry: CaptureSlotMedia = {
          slotIndex: prev.length,
          id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          photo: photoAsset,
          video: videoAsset,
          selectedType: 'photo',
          capturedAt: now,
        };
        return [...prev, slotEntry];
      });
    },
    [requiredCount, setCaptureSlots]
  );

  const createPhotoAsset = useCallback((): MediaAsset | undefined => {
    const dataUrl = captureFrame(mirrorPreview);
    if (!dataUrl) return undefined;
    const videoEl = videoRef.current;
    return {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'photo',
      url: dataUrl,
      mimeType: 'image/jpeg',
      width: videoEl?.videoWidth || undefined,
      height: videoEl?.videoHeight || undefined,
      capturedAt: new Date().toISOString(),
    };
  }, [captureFrame, mirrorPreview, videoRef]);

  const executeSlotCapture = useCallback(
    async (onSlotComplete: () => void) => {
      let recorderStarted = false;
      if (videoRef.current) {
        recorderStarted = recorderRef.current.start(videoRef.current, mirrorPreview);
      }

      let remaining = countdownSeconds;
      setCountdownValue(remaining);
      if (!soundMuted) playCountdownBeep(false);

      timerRef.current = window.setInterval(async () => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdownValue(remaining);
          if (!soundMuted) playCountdownBeep(remaining === 1);
          return;
        }

        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setCountdownValue(null);

        if (!soundMuted) playShutterSound();
        setShowFlash(true);
        window.setTimeout(() => setShowFlash(false), 420);

        const photoAsset = createPhotoAsset();

        let videoAsset: MediaAsset | undefined;
        if (recorderStarted) {
          await new Promise((r) => window.setTimeout(r, 250));
          const clip = await recorderRef.current.stop();
          if (clip) {
            videoAsset = {
              id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'video',
              url: clip.url,
              blob: clip.blob,
              mimeType: clip.mimeType,
              duration: clip.duration,
              width: clip.width,
              height: clip.height,
              size: clip.size,
              capturedAt: new Date().toISOString(),
            };
          }
        }

        if (photoAsset || videoAsset) {
          saveSlotResult(photoAsset, videoAsset);
        } else {
          showToast('Capture failed. Please retry.', 'error');
        }
        onSlotComplete();
      }, 1000);
    },
    [
      countdownSeconds,
      createPhotoAsset,
      mirrorPreview,
      saveSlotResult,
      showToast,
      soundMuted,
      videoRef,
    ]
  );

  const startAutoSequence = useCallback(() => {
    if (status !== 'ready' || isCapturing || captureSlots.length >= requiredCount) {
      return;
    }

    setIsCapturing(true);
    isSequenceActiveRef.current = true;

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      executeSlotCapture(() => {
        const nextTotal = shotsDoneSoFar + 1;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), 750);
        } else {
          setIsCapturing(false);
          isSequenceActiveRef.current = false;
        }
      });
    };

    runStep(captureSlots.length);
  }, [
    captureSlots.length,
    executeSlotCapture,
    isCapturing,
    requiredCount,
    status,
  ]);

  const allCaptured = captureSlots.length >= requiredCount;

  // Auto-advance to Result Center shortly after all slots finish
  useEffect(() => {
    if (!allCaptured) return;
    const t = window.setTimeout(() => {
      navigate('/booth/preview');
    }, 900);
    return () => window.clearTimeout(t);
  }, [allCaptured, navigate]);

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-[#181726] select-none">
      {/* Full-Screen Live Camera Backdrop */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
          mirrorPreview ? '-scale-x-100' : ''
        } ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Subtle vignette so centered template & overlays pop */}
      <div className="pointer-events-none absolute inset-0 bg-black/30 backdrop-blur-[2px]" />

      {/* Minimal Top-Left Close Button */}
      <button
        type="button"
        onClick={() => {
          clearTimers();
          navigate('/booth/templates');
        }}
        aria-label="Back to templates"
        className="absolute top-5 left-5 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md border border-white/15 hover:bg-black/55 transition-colors cursor-pointer"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Subtle Top-Right Progress Pill */}
      <div className="absolute top-5 right-5 z-30 rounded-full bg-black/35 px-4 py-1.5 text-xs font-bold text-white/90 backdrop-blur-md border border-white/15">
        {captureSlots.length} / {requiredCount}
      </div>

      {/* Main Centered Live Template Composition */}
      <main className="relative z-10 flex h-full w-full flex-col items-center justify-center px-4 py-16">
        {status !== 'ready' ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-3xl bg-white/90 px-8 py-10 text-center shadow-2xl backdrop-blur-md">
            <p className="text-sm font-medium text-[#25243A]">
              {errorMessage || 'Connecting to camera...'}
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={() => startCamera(selectedDeviceId || undefined)}
            >
              Retry Camera
            </Button>
          </div>
        ) : (
          <LiveTemplateStage
            template={selectedTemplate}
            slots={captureSlots}
            activeSlotIndex={allCaptured ? -1 : activeSlotIndex}
            liveStream={stream}
            liveFraming={{ ...DEFAULT_FRAMING, mirror: mirrorPreview }}
            countdownValue={null}
            showFlash={false}
            brandName={settings.brandName}
            fullScreen
          />
        )}
      </main>

      {/* LumaBooth-Style Center Countdown Ring */}
      {countdownValue !== null && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="flex h-44 w-44 sm:h-52 sm:w-52 items-center justify-center rounded-full bg-black/45 text-7xl sm:text-8xl font-extrabold text-[#FDE68A] shadow-2xl border-4 border-[#FDE68A]/85 backdrop-blur-sm">
            {countdownValue}
          </div>
        </div>
      )}

      {/* Full-Screen Shutter Flash */}
      {showFlash && (
        <div className="pointer-events-none absolute inset-0 z-40 bg-white animate-flash" />
      )}

      {/* Bottom Minimal Controls & Thumbnail Strip */}
      <div className="absolute inset-x-0 bottom-5 z-30 flex flex-col items-center gap-3 px-4">
        {!isCapturing && !allCaptured && status === 'ready' && (
          <Button
            variant="primary"
            size="lg"
            onClick={startAutoSequence}
            iconLeft={<Camera className="h-4 w-4" />}
            className="shadow-2xl"
          >
            Tap to Start
          </Button>
        )}

        {allCaptured && (
          <Button
            variant="primary"
            size="lg"
            onClick={() => navigate('/booth/preview')}
            iconRight={<ArrowRight className="h-4 w-4" />}
            className="shadow-2xl"
          >
            View Result
          </Button>
        )}

        {/* Minimal Bottom Thumbnail Strip (LumaBooth style) */}
        <div className="flex items-center gap-2 rounded-2xl bg-black/35 p-2 backdrop-blur-md border border-white/15">
          {Array.from({ length: requiredCount }).map((_, idx) => {
            const slot = captureSlots[idx];
            return (
              <div
                key={idx}
                className={`relative h-14 w-16 sm:h-16 sm:w-20 overflow-hidden rounded-xl border transition-all ${
                  slot
                    ? 'border-white shadow-md'
                    : idx === activeSlotIndex && isCapturing
                    ? 'border-[#FDE68A] bg-white/15'
                    : 'border-white/20 bg-white/10'
                }`}
              >
                {slot?.photo ? (
                  <img
                    src={slot.photo.url}
                    alt={`Capture ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-sm font-bold text-[#FDE68A]/85">
                    {idx + 1}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
