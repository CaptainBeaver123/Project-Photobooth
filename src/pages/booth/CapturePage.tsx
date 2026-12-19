import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, CheckCircle2, Play, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { upsertSessionHistory } from '../../services/storage';
import {
  playCountdownBeep,
  playSessionCompleteSound,
  playShutterSound,
  playSlotCompleteSound,
} from '../../utils/sound';
import { MirrorAwareClipRecorder } from '../../utils/videoRecorder';
import { dslrBridge } from '../../services/dslrBridge';
import { LiveViewStreamRecorder } from '../../utils/liveViewRecorder';
import type {
  CaptureSlotMedia,
  DslrStatusSnapshot,
  MediaAsset,
} from '../../types/photobooth';

type CapturePhase =
  | 'IDLE'
  | 'STANDBY'
  | 'COUNTDOWN'
  | 'CAPTURING'
  | 'WAITING_FOR_NEXT'
  | 'COMPLETED';

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    settings,
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    countdownSeconds,
    setCountdownSeconds,
    soundMuted,
    activeSessionId,
    captureProcedure,
    setCaptureProcedure,
    retakeSlotIndex,
    setRetakeSlotIndex,
    selectedTemplate,
    captureSlots,
    setCaptureSlots,
  } = useBooth();

  const isDslr = settings.cameraSource === 'dslr';

  const { videoRef, status, errorMessage, startCamera, captureFrame } =
    useCamera({
      deviceId: selectedDeviceId,
      onDeviceChange: setSelectedDeviceId,
    });

  const dslrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dslrStatus, setDslrStatus] = useState<DslrStatusSnapshot | null>(null);
  const [dslrError, setDslrError] = useState<string>('');
  const [dslrHasFrame, setDslrHasFrame] = useState(false);

  const requiredCount = selectedTemplate.photoCount;
  const isRetakeMode = retakeSlotIndex !== null;

  const [phase, setPhase] = useState<CapturePhase>('IDLE');
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [showFlash, setShowFlash] = useState(false);
  const [slotFeedback, setSlotFeedback] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const isSequenceActiveRef = useRef(false);
  const sessionStartRef = useRef<number>(Date.now());
  const recorderRef = useRef<MirrorAwareClipRecorder>(new MirrorAwareClipRecorder());
  const dslrRecorderRef = useRef<LiveViewStreamRecorder>(
    new LiveViewStreamRecorder()
  );
  const mirrorRef = useRef(mirrorPreview);
  mirrorRef.current = mirrorPreview;

  const connectDslr = useCallback(async () => {
    setDslrError('');
    setDslrHasFrame(false);
    try {
      dslrBridge.configure(settings.dslrBridgeUrl, settings.dslrBridgeToken);
      const snap = await dslrBridge.connect();
      setDslrStatus(snap);
      dslrBridge.connectWebSocket();
      if (!snap.liveViewActive) {
        const lv = await dslrBridge.startLiveView();
        setDslrStatus(lv);
        if (!lv.liveViewActive) {
          window.setTimeout(async () => {
            try {
              const refreshed = await dslrBridge.getStatus();
              setDslrStatus(refreshed);
            } catch {
              // ignore
            }
          }, 500);
        }
      }
    } catch (err) {
      setDslrError(
        err instanceof Error
          ? err.message
          : 'Could not reach Windows Canon Bridge.'
      );
    }
  }, [settings.dslrBridgeToken, settings.dslrBridgeUrl]);

  useEffect(() => {
    if (!isDslr) return;
    connectDslr();

    const unsubEvt = dslrBridge.onEvent((evt, data) => {
      if (evt === 'camera.status' && data) {
        setDslrStatus(data as DslrStatusSnapshot);
      } else if (evt === 'liveview.interrupted') {
        dslrRecorderRef.current.noteInterruption();
      }
    });

    const unsubFrame = dslrBridge.onLiveViewFrame(async (blob) => {
      const canvas = dslrCanvasRef.current;
      if (!canvas) return;
      try {
        const bmp = await createImageBitmap(blob);
        if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
          canvas.width = bmp.width;
          canvas.height = bmp.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          if (mirrorRef.current) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(bmp, 0, 0);
          ctx.restore();
        }
        bmp.close();
        setDslrHasFrame(true);
        dslrRecorderRef.current.noteFrameReceived();
      } catch {
        // ignore transient decode error
      }
    });

    return () => {
      unsubEvt();
      unsubFrame();
    };
  }, [connectDslr, isDslr]);

  const cameraReady = isDslr
    ? Boolean(dslrStatus?.connected && (dslrStatus?.liveViewActive || dslrHasFrame))
    : status === 'ready';

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    recorderRef.current.cancel();
    dslrRecorderRef.current.cancel();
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
    if (cameraReady && phase === 'IDLE') {
      if (!isRetakeMode && captureSlots.length >= requiredCount) {
        setPhase('COMPLETED');
      } else {
        setPhase('STANDBY');
      }
    } else if (!cameraReady && phase === 'STANDBY') {
      setPhase('IDLE');
    }
  }, [cameraReady, captureSlots.length, isRetakeMode, phase, requiredCount]);

  const activeSlotIndex = isRetakeMode
    ? retakeSlotIndex
    : Math.min(captureSlots.length, requiredCount - 1);

  const saveSlotResult = useCallback(
    (
      targetIndex: number | null,
      photoAsset?: MediaAsset,
      videoAsset?: MediaAsset
    ): boolean => {
      if (!photoAsset && !videoAsset) return false;
      const now = new Date().toISOString();

      setCaptureSlots((prev) => {
        if (targetIndex !== null && targetIndex >= 0 && targetIndex < prev.length) {
          const old = prev[targetIndex];
          // Only revoke old video URL AFTER new capture has succeeded
          if (old?.video?.url.startsWith('blob:')) {
            URL.revokeObjectURL(old.video.url);
          }
          const copy = [...prev];
          copy[targetIndex] = {
            ...old,
            slotIndex: targetIndex,
            photo: photoAsset || old.photo,
            video: videoAsset || old.video,
            capturedAt: now,
          };
          return copy;
        }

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

  const soundEnabled = !soundMuted && settings.soundEnabled;

  const executeSlotCapture = useCallback(
    async (
      targetIndex: number | null,
      onSlotComplete: (success: boolean) => void
    ) => {
      let recorderStarted = false;
      if (isDslr) {
        if (dslrCanvasRef.current) {
          recorderStarted = dslrRecorderRef.current.start(dslrCanvasRef.current);
        }
      } else if (videoRef.current) {
        recorderStarted = recorderRef.current.start(videoRef.current, mirrorPreview);
      }

      setPhase('COUNTDOWN');
      let remaining = countdownSeconds;
      setCountdownValue(remaining);
      if (soundEnabled) {
        playCountdownBeep(false, {
          volume: settings.soundVolume,
          preset: settings.soundPreset,
          customUrl: settings.customCountdownSoundUrl,
        });
      }

      timerRef.current = window.setInterval(async () => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdownValue(remaining);
          if (soundEnabled) {
            playCountdownBeep(remaining === 1, {
              volume: settings.soundVolume,
              preset: settings.soundPreset,
              customUrl: settings.customCountdownSoundUrl,
            });
          }
          return;
        }

        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setCountdownValue(null);
        setPhase('CAPTURING');

        if (soundEnabled) {
          playShutterSound({
            volume: settings.soundVolume,
            customUrl: settings.customShutterSoundUrl,
          });
        }
        setShowFlash(true);
        window.setTimeout(() => setShowFlash(false), 420);

        let photoAsset: MediaAsset | undefined;
        let videoAsset: MediaAsset | undefined;

        if (isDslr) {
          try {
            const rec = await dslrBridge.capturePhoto();
            const dataUrl = await dslrBridge.fetchCapturedImageDataUrl(rec.captureId);
            photoAsset = {
              id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'photo',
              url: dataUrl,
              mimeType: 'image/jpeg',
              size: rec.fileSize,
              capturedAt: new Date().toISOString(),
            };
          } catch (err) {
            dslrRecorderRef.current.cancel();
            showToast(
              err instanceof Error
                ? `DSLR capture failed: ${err.message}`
                : 'DSLR shutter capture failed. Existing slots preserved.',
              'error'
            );
            onSlotComplete(false);
            return;
          }

          if (recorderStarted) {
            await new Promise((r) => window.setTimeout(r, 350));
            const clip = await dslrRecorderRef.current.stop();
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
        } else {
          photoAsset = createPhotoAsset();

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
        }

        const ok = saveSlotResult(targetIndex, photoAsset, videoAsset);
        if (ok) {
          if (soundEnabled) playSlotCompleteSound(settings.soundVolume);
          const labelIdx = targetIndex !== null ? targetIndex + 1 : captureSlots.length + 1;
          setSlotFeedback(`Slot #${labelIdx} Saved`);
          window.setTimeout(() => setSlotFeedback(null), 1100);
        } else {
          showToast('Capture failed. Existing assets preserved.', 'error');
        }
        onSlotComplete(ok);
      }, 1000);
    },
    [
      captureSlots.length,
      countdownSeconds,
      createPhotoAsset,
      isDslr,
      mirrorPreview,
      saveSlotResult,
      settings.customCountdownSoundUrl,
      settings.customShutterSoundUrl,
      settings.soundPreset,
      settings.soundVolume,
      showToast,
      soundEnabled,
      videoRef,
    ]
  );

  // Automatic Capture: runs all remaining slots sequentially after one Start
  const startAutomaticProcedure = useCallback(() => {
    if (
      !cameraReady ||
      phase !== 'STANDBY' ||
      isSequenceActiveRef.current ||
      captureSlots.length >= requiredCount
    ) {
      return;
    }

    sessionStartRef.current = Date.now();
    isSequenceActiveRef.current = true;
    const interShotDelayMs = isDslr
      ? Math.max(750, settings.flashRecycleDelayMs)
      : 750;

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      executeSlotCapture(null, (ok) => {
        const nextTotal = ok ? shotsDoneSoFar + 1 : shotsDoneSoFar;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), interShotDelayMs);
        } else {
          isSequenceActiveRef.current = false;
          setPhase(nextTotal >= requiredCount ? 'COMPLETED' : 'STANDBY');
        }
      });
    };

    runStep(captureSlots.length);
  }, [
    cameraReady,
    captureSlots.length,
    executeSlotCapture,
    isDslr,
    phase,
    requiredCount,
    settings.flashRecycleDelayMs,
  ]);

  // Manual Capture (or Single Slot Retake)
  const triggerManualOrRetakeCapture = useCallback(() => {
    if (
      !cameraReady ||
      (phase !== 'STANDBY' && phase !== 'WAITING_FOR_NEXT') ||
      isSequenceActiveRef.current
    ) {
      return;
    }

    if (!isRetakeMode && captureSlots.length >= requiredCount) return;

    if (captureSlots.length === 0) {
      sessionStartRef.current = Date.now();
    }

    isSequenceActiveRef.current = true;
    const currentDone = captureSlots.length;

    executeSlotCapture(isRetakeMode ? retakeSlotIndex : null, (ok) => {
      isSequenceActiveRef.current = false;
      if (isRetakeMode) {
        setRetakeSlotIndex(null);
        setPhase('COMPLETED');
        return;
      }
      const nextTotal = ok ? currentDone + 1 : currentDone;
      if (nextTotal >= requiredCount) {
        setPhase('COMPLETED');
      } else {
        setPhase('WAITING_FOR_NEXT');
      }
    });
  }, [
    cameraReady,
    captureSlots.length,
    executeSlotCapture,
    isRetakeMode,
    phase,
    requiredCount,
    retakeSlotIndex,
    setRetakeSlotIndex,
  ]);

  // Record Session History & Navigate to Session Review when COMPLETED
  useEffect(() => {
    if (phase !== 'COMPLETED') return;
    if (soundEnabled) playSessionCompleteSound(settings.soundVolume);

    const durationSec = Math.max(
      1,
      Math.round((Date.now() - sessionStartRef.current) / 1000)
    );

    upsertSessionHistory({
      sessionId: activeSessionId,
      createdAt: new Date().toISOString(),
      templateId: selectedTemplate.id,
      templateName: selectedTemplate.name,
      captureProcedure,
      completedSlots: requiredCount,
      generatedOutputs: [],
      exportStatus: 'captured',
      durationSeconds: durationSec,
    });

    const t = window.setTimeout(() => {
      navigate('/booth/review');
    }, 900);
    return () => window.clearTimeout(t);
  }, [
    activeSessionId,
    captureProcedure,
    navigate,
    phase,
    requiredCount,
    selectedTemplate.id,
    selectedTemplate.name,
    settings.soundVolume,
    soundEnabled,
  ]);

  const showProgressStrip = phase !== 'STANDBY' && phase !== 'IDLE';

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-black select-none">
      {/* Single Full-Screen Live Camera Feed */}
      {isDslr ? (
        <canvas
          ref={dslrCanvasRef}
          className={`h-full w-full object-cover ${
            cameraReady ? 'opacity-100' : 'opacity-20'
          }`}
        />
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${
            mirrorPreview ? '-scale-x-100' : ''
          } ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
        />
      )}

      {/* Camera Error / Loading Fallback */}
      {!cameraReady && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 px-4">
          <div className="flex flex-col items-center gap-4 rounded-3xl bg-white/95 px-8 py-8 text-center shadow-2xl">
            <p className="text-sm font-medium text-[#25243A]">
              {isDslr
                ? dslrError || 'Connecting to Canon EOS 7D Live View...'
                : errorMessage || 'Connecting to camera...'}
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={() =>
                isDslr
                  ? connectDslr()
                  : startCamera(selectedDeviceId || undefined)
              }
            >
              {isDslr ? 'Reconnect Canon EOS 7D' : 'Retry Camera'}
            </Button>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Close Button */}
      <button
        type="button"
        onClick={() => {
          clearTimers();
          if (isRetakeMode) {
            setRetakeSlotIndex(null);
            navigate('/booth/review');
          } else {
            navigate('/booth/templates');
          }
        }}
        aria-label={isRetakeMode ? 'Back to review' : 'Exit capture'}
        className="absolute top-5 left-5 z-30 flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-white/90 backdrop-blur-md border border-white/15 hover:bg-black/55 transition-colors cursor-pointer"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Subtle Slot Saved / Completion Pill */}
      {(slotFeedback || phase === 'COMPLETED') && (
        <div className="pointer-events-none absolute top-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-emerald-500/90 px-4 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md">
          <CheckCircle2 className="h-4 w-4" />
          <span>{phase === 'COMPLETED' ? 'Session Complete!' : slotFeedback}</span>
        </div>
      )}

      {/* STANDBY: Unified Non-Overlapping Horizontal Control Bar */}
      {phase === 'STANDBY' && cameraReady && (
        <div className="absolute inset-x-0 bottom-8 z-30 flex justify-center px-4">
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-3xl bg-black/50 p-2.5 backdrop-blur-md border border-white/15 shadow-2xl">
            {!isRetakeMode && (
              <div className="inline-flex items-center rounded-full bg-white/10 p-1">
                <button
                  type="button"
                  onClick={() => setCaptureProcedure('auto')}
                  className={`rounded-full px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    captureProcedure === 'auto'
                      ? 'bg-white text-[#25243A] shadow-xs'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  Automatic
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureProcedure('manual')}
                  className={`rounded-full px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                    captureProcedure === 'manual'
                      ? 'bg-white text-[#25243A] shadow-xs'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  Manual
                </button>
              </div>
            )}

            {isRetakeMode ? (
              <Button
                variant="primary"
                size="lg"
                onClick={triggerManualOrRetakeCapture}
                iconLeft={<Camera className="h-4 w-4" />}
                className="min-w-[200px] shadow-[0_12px_30px_-6px_rgba(139,92,246,0.65)]"
              >
                Retake Pose {(retakeSlotIndex ?? 0) + 1}
              </Button>
            ) : captureProcedure === 'auto' ? (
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
                onClick={triggerManualOrRetakeCapture}
                iconLeft={<Camera className="h-4 w-4" />}
                className="min-w-[190px] shadow-[0_12px_30px_-6px_rgba(139,92,246,0.65)]"
              >
                Capture Pose {captureSlots.length + 1}
              </Button>
            )}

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
      {captureProcedure === 'manual' &&
        !isRetakeMode &&
        cameraReady &&
        phase === 'WAITING_FOR_NEXT' && (
          <div className="absolute inset-x-0 bottom-28 z-30 flex justify-center px-4">
            <Button
              variant="primary"
              size="xl"
              onClick={triggerManualOrRetakeCapture}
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
