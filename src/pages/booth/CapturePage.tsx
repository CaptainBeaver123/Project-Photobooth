import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Play, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { playCountdownBeep, playShutterSound } from '../../utils/sound';
import { MirrorAwareClipRecorder } from '../../utils/videoRecorder';
import type { CaptureSlotMedia, MediaAsset } from '../../types/photobooth';

type CapturePhase =
  | 'IDLE'
  | 'STANDBY'
  | 'COUNTDOWN'
  | 'CAPTURING'
  | 'WAITING_FOR_NEXT'
  | 'COMPLETED';

type CaptureProcedure = 'auto' | 'manual';

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    countdownSeconds,
    setCountdownSeconds,
    soundMuted,
    selectedTemplate,
    captureSlots,
    setCaptureSlots,
  } = useBooth();

  const { videoRef, status, errorMessage, startCamera, captureFrame } =
    useCamera({
      deviceId: selectedDeviceId,
      onDeviceChange: setSelectedDeviceId,
    });

  const requiredCount = selectedTemplate.photoCount;

  const [phase, setPhase] = useState<CapturePhase>('IDLE');
  const [procedure, setProcedure] = useState<CaptureProcedure>('auto');
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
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
    setCountdownValue(null);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  // Transition IDLE -> STANDBY when camera becomes ready (never auto-starts capture)
  useEffect(() => {
    if (status === 'ready' && phase === 'IDLE') {
      setPhase(captureSlots.length >= requiredCount ? 'COMPLETED' : 'STANDBY');
    } else if (status !== 'ready' && phase === 'STANDBY') {
      setPhase('IDLE');
    }
  }, [captureSlots.length, phase, requiredCount, status]);

  const activeSlotIndex = Math.min(captureSlots.length, requiredCount - 1);

  const saveSlotResult = useCallback(
    (photoAsset?: MediaAsset, videoAsset?: MediaAsset): boolean => {
      if (!photoAsset && !videoAsset) return false;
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
      return true;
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
    async (onSlotComplete: (success: boolean) => void) => {
      let recorderStarted = false;
      if (videoRef.current) {
        recorderStarted = recorderRef.current.start(videoRef.current, mirrorPreview);
      }

      setPhase('COUNTDOWN');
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
        setPhase('CAPTURING');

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

        const ok = saveSlotResult(photoAsset, videoAsset);
        if (!ok) {
          showToast('Capture failed for this slot. Please try again.', 'error');
        }
        onSlotComplete(ok);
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

  // Automatic Capture: runs all remaining slots sequentially after one Start
  const startAutomaticProcedure = useCallback(() => {
    if (
      status !== 'ready' ||
      phase !== 'STANDBY' ||
      isSequenceActiveRef.current ||
      captureSlots.length >= requiredCount
    ) {
      return;
    }

    isSequenceActiveRef.current = true;

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      executeSlotCapture((ok) => {
        const nextTotal = ok ? shotsDoneSoFar + 1 : shotsDoneSoFar;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), 750);
        } else {
          isSequenceActiveRef.current = false;
          setPhase(nextTotal >= requiredCount ? 'COMPLETED' : 'STANDBY');
        }
      });
    };

    runStep(captureSlots.length);
  }, [captureSlots.length, executeSlotCapture, phase, requiredCount, status]);

  // Manual Capture: captures exactly ONE slot, then stops in WAITING_FOR_NEXT
  const triggerManualSlotCapture = useCallback(() => {
    if (
      status !== 'ready' ||
      (phase !== 'STANDBY' && phase !== 'WAITING_FOR_NEXT') ||
      isSequenceActiveRef.current ||
      captureSlots.length >= requiredCount
    ) {
      return;
    }

    isSequenceActiveRef.current = true;
    const currentDone = captureSlots.length;

    executeSlotCapture((ok) => {
      isSequenceActiveRef.current = false;
      const nextTotal = ok ? currentDone + 1 : currentDone;
      if (nextTotal >= requiredCount) {
        setPhase('COMPLETED');
      } else {
        setPhase('WAITING_FOR_NEXT');
      }
    });
  }, [captureSlots.length, executeSlotCapture, phase, requiredCount, status]);

  // Navigate to Preview/Result only after all slots are COMPLETED
  useEffect(() => {
    if (phase !== 'COMPLETED') return;
    const t = window.setTimeout(() => {
      navigate('/booth/preview');
    }, 850);
    return () => window.clearTimeout(t);
  }, [navigate, phase]);

  const showProgressStrip = phase !== 'STANDBY' && phase !== 'IDLE';

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-black select-none">
      {/* Single Full-Screen Live Camera Feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`h-full w-full object-cover ${
          mirrorPreview ? '-scale-x-100' : ''
        } ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Camera Error / Loading Fallback */}
      {status !== 'ready' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 px-4">
          <div className="flex flex-col items-center gap-4 rounded-3xl bg-white/95 px-8 py-8 text-center shadow-2xl">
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
        </div>
      )}

      {/* Minimal Top-Left Close Button */}
      <button
        type="button"
        onClick={() => {
          clearTimers();
          navigate('/booth/templates');
        }}
        aria-label="Exit capture"
        className="absolute top-5 left-5 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md border border-white/15 hover:bg-black/55 transition-colors cursor-pointer"
      >
        <X className="h-5 w-5" />
      </button>

      {/* STANDBY: Unified Non-Overlapping Horizontal Control Bar */}
      {phase === 'STANDBY' && status === 'ready' && (
        <div className="absolute inset-x-0 bottom-8 z-30 flex justify-center px-4">
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-3xl bg-black/50 p-2.5 backdrop-blur-md border border-white/15 shadow-2xl">
            {/* Section A — Capture Mode */}
            <div className="inline-flex items-center rounded-full bg-white/10 p-1">
              <button
                type="button"
                onClick={() => setProcedure('auto')}
                className={`rounded-full px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  procedure === 'auto'
                    ? 'bg-white text-[#25243A] shadow-xs'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                Automatic
              </button>
              <button
                type="button"
                onClick={() => setProcedure('manual')}
                className={`rounded-full px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  procedure === 'manual'
                    ? 'bg-white text-[#25243A] shadow-xs'
                    : 'text-white/85 hover:text-white'
                }`}
              >
                Manual
              </button>
            </div>

            {/* Section B — Capture Action */}
            {procedure === 'auto' ? (
              <Button
                variant="primary"
                size="lg"
                onClick={startAutomaticProcedure}
                iconLeft={<Play className="h-4 w-4 fill-current" />}
                className="min-w-[190px] shadow-[0_12px_30px_-6px_rgba(139,92,246,0.65)]"
              >
                Start Procedure
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                onClick={triggerManualSlotCapture}
                iconLeft={<Camera className="h-4 w-4" />}
                className="min-w-[190px] shadow-[0_12px_30px_-6px_rgba(139,92,246,0.65)]"
              >
                Capture Pose {captureSlots.length + 1}
              </Button>
            )}

            {/* Section C — Countdown Duration */}
            <div className="inline-flex items-center rounded-full bg-white/10 p-1">
              {([3, 5, 10] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setCountdownSeconds(sec)}
                  className={`rounded-full px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    countdownSeconds === sec
                      ? 'bg-[#FDE68A] text-[#25243A] shadow-xs'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MANUAL WAITING_FOR_NEXT: Capture Pose N Button above progress strip */}
      {procedure === 'manual' && status === 'ready' && phase === 'WAITING_FOR_NEXT' && (
        <div className="absolute inset-x-0 bottom-28 z-30 flex justify-center px-4">
          <Button
            variant="primary"
            size="xl"
            onClick={triggerManualSlotCapture}
            iconLeft={<Camera className="h-5 w-5" />}
            className="min-w-[220px] shadow-[0_16px_40px_-8px_rgba(139,92,246,0.65)]"
          >
            Capture Pose {captureSlots.length + 1}
          </Button>
        </div>
      )}

      {/* COUNTDOWN: Large Outlined Number Only (No circular background) */}
      {phase === 'COUNTDOWN' && countdownValue !== null && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span
            key={countdownValue}
            className="text-[11rem] sm:text-[15rem] leading-none font-black select-none"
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

      {/* Full-Screen Shutter Flash */}
      {showFlash && (
        <div className="pointer-events-none absolute inset-0 z-40 bg-white animate-flash" />
      )}

      {/* Bottom Horizontal Capture Progress Strip */}
      {showProgressStrip && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
          <div className="flex items-center gap-2 rounded-2xl bg-black/40 p-2 backdrop-blur-md border border-white/15">
            {Array.from({ length: requiredCount }).map((_, idx) => {
              const slot = captureSlots[idx];
              const isActive =
                idx === activeSlotIndex && phase !== 'COMPLETED';
              return (
                <div
                  key={idx}
                  className={`relative h-14 w-16 sm:h-16 sm:w-20 overflow-hidden rounded-xl border transition-all ${
                    slot
                      ? 'border-white shadow-md'
                      : isActive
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
      )}
    </div>
  );
};
