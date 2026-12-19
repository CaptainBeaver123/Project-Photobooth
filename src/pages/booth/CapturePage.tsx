import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { playCountdownBeep, playShutterSound } from '../../utils/sound';
import { MirrorAwareClipRecorder } from '../../utils/videoRecorder';
import type { CaptureSlotMedia, MediaAsset } from '../../types/photobooth';

type CapturePhase = 'IDLE' | 'STANDBY' | 'COUNTDOWN' | 'CAPTURING' | 'COMPLETED';

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    countdownSeconds,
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

        if (photoAsset || videoAsset) {
          saveSlotResult(photoAsset, videoAsset);
        } else {
          showToast('Capture failed for this slot.', 'error');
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

  const handleStartSession = useCallback(() => {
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

      executeSlotCapture(() => {
        const nextTotal = shotsDoneSoFar + 1;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), 750);
        } else {
          isSequenceActiveRef.current = false;
          setPhase('COMPLETED');
        }
      });
    };

    runStep(captureSlots.length);
  }, [captureSlots.length, executeSlotCapture, phase, requiredCount, status]);

  // Navigate to Preview/Result only after the session is completed
  useEffect(() => {
    if (phase !== 'COMPLETED') return;
    const t = window.setTimeout(() => {
      navigate('/booth/preview');
    }, 850);
    return () => window.clearTimeout(t);
  }, [navigate, phase]);

  const isSessionActive =
    phase === 'COUNTDOWN' || phase === 'CAPTURING' || phase === 'COMPLETED';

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

      {/* STANDBY: Prominent Tap to Start Button (Bottom-Center) */}
      {phase === 'STANDBY' && status === 'ready' && (
        <div className="absolute inset-x-0 bottom-10 z-30 flex justify-center px-4">
          <Button
            variant="primary"
            size="xl"
            onClick={handleStartSession}
            iconLeft={<Camera className="h-5 w-5" />}
            className="min-w-[240px] shadow-[0_16px_40px_-8px_rgba(139,92,246,0.65)]"
          >
            Tap to Start
          </Button>
        </div>
      )}

      {/* COUNTDOWN: Centered Translucent Countdown Circle */}
      {phase === 'COUNTDOWN' && countdownValue !== null && (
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

      {/* CAPTURING / COMPLETED: Bottom Horizontal Capture Progress Strip */}
      {isSessionActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex justify-center px-4">
          <div className="flex items-center gap-2 rounded-2xl bg-black/40 p-2 backdrop-blur-md border border-white/15">
            {Array.from({ length: requiredCount }).map((_, idx) => {
              const slot = captureSlots[idx];
              const isActive = idx === activeSlotIndex && phase !== 'COMPLETED';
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
