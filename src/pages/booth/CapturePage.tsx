import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, CheckCircle2, Play, RotateCcw, Wifi, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useRemote } from '../../context/RemoteContext';
import { useCamera } from '../../hooks/useCamera';
import { useCanonCamera } from '../../hooks/useCanonCamera';
import { useWebcamFlashCamera } from '../../hooks/useWebcamFlashCamera';
import { DEFAULT_FLASH_DETECTION_CONFIG } from '../../utils/flashDetector';
import { upsertSessionHistory } from '../../services/storage';
import {
  playCountdownBeep,
  playSessionCompleteSound,
  playShutterSound,
  playSlotCompleteSound,
} from '../../utils/sound';
import { MirrorAwareClipRecorder } from '../../utils/videoRecorder';
import { LiveViewStreamRecorder } from '../../utils/liveViewRecorder';
import { LiveTemplateStage } from '../../components/booth/LiveTemplateStage';
import { SplitViewCameraPanel } from '../../components/booth/SplitViewCameraPanel';
import { DEFAULT_FRAMING, type CaptureSlotMedia, type MediaAsset } from '../../types/photobooth';

type LiveViewMode = 'fullscreen' | 'template' | 'split';

type CapturePhase =
  | 'IDLE'
  | 'STANDBY'
  | 'COUNTDOWN'
  | 'CAPTURING'
  | 'PHOTO_HOLD'
  | 'WAITING_FOR_NEXT'
  | 'COMPLETED';

interface HeldCapture {
  targetIndex: number | null;
  displaySlotNumber: number;
  photoAsset?: MediaAsset;
  videoAsset?: MediaAsset;
}

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    isHostActive,
    status: remoteStatus,
    connectedDeviceName,
    publishState,
    publishPreviewFrame,
    registerCommandHandler,
  } = useRemote();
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
    selectedEvent,
    captureSlots,
    setCaptureSlots,
  } = useBooth();

  const isDslr = settings.cameraSource === 'dslr';
  const isWebcamFlash = settings.cameraSource === 'webcam_flash';
  const flashConfig = settings.flashDetection || DEFAULT_FLASH_DETECTION_CONFIG;
  const useExternalVideoCam =
    settings.videoCameraSource === 'external_webcam' &&
    Boolean(settings.videoDeviceId);
  const effectiveCountdown = useExternalVideoCam
    ? settings.videoDurationSeconds || countdownSeconds
    : countdownSeconds;

  const webcamRecorderRef = useRef<MirrorAwareClipRecorder>(
    new MirrorAwareClipRecorder()
  );
  const externalVideoRecorderRef = useRef<MirrorAwareClipRecorder>(
    new MirrorAwareClipRecorder()
  );
  const recorderRef = useRef<LiveViewStreamRecorder>(
    new LiveViewStreamRecorder()
  );

  const {
    videoRef: externalVideoRef,
    status: externalVideoStatus,
  } = useCamera({
    deviceId: settings.videoDeviceId || undefined,
    enabled: useExternalVideoCam,
  });

  const {
    videoRef,
    status: webcamStatus,
    errorMessage: webcamError,
    startCamera,
    captureFrame,
  } = useCamera({
    deviceId: selectedDeviceId,
    enabled: settings.cameraSource === 'webcam',
    onDeviceChange: setSelectedDeviceId,
  });

  const {
    videoRef: flashVideoRef,
    status: flashStatus,
    errorMessage: flashError,
    diagnostics: flashDiagnostics,
    startCamera: startFlashCamera,
    waitForFlashCapture,
    cancelFlashWait,
  } = useWebcamFlashCamera({
    deviceId: selectedDeviceId,
    enabled: isWebcamFlash,
    config: flashConfig,
    mirrorPreview,
    onDeviceChange: setSelectedDeviceId,
  });

  const {
    canvasRef,
    errorMessage: dslrError,
    liveViewReady: dslrReady,
    reconnect,
  } = useCanonCamera({
    mirrorPreview,
    enabled: isDslr,
    onFrameDrawn: () => recorderRef.current.noteFrameReceived(),
  });

  const liveViewReady = isDslr
    ? dslrReady
    : isWebcamFlash
    ? flashStatus === 'ready'
    : webcamStatus === 'ready';

  const requiredCount = selectedTemplate.photoCount;
  const isRetakeMode = retakeSlotIndex !== null;

  const [phase, setPhase] = useState<CapturePhase>('IDLE');
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [showFlash, setShowFlash] = useState(false);
  const [slotFeedback, setSlotFeedback] = useState<string | null>(null);
  const [heldCapture, setHeldCapture] = useState<HeldCapture | null>(null);
  const [afBanner, setAfBanner] = useState<{
    state: 'focusing' | 'locked' | 'failed';
    message: string;
    retry?: () => void;
  } | null>(null);
  const [liveViewMode, setLiveViewMode] = useState<LiveViewMode>('fullscreen');

  const timerRef = useRef<number | null>(null);
  const nextShotTimerRef = useRef<number | null>(null);
  const isSequenceActiveRef = useRef(false);
  const sessionStartRef = useRef<number>(0);
  const holdContextRef = useRef<{ isAuto: boolean; shotsDoneSoFar: number }>({
    isAuto: false,
    shotsDoneSoFar: 0,
  });

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (nextShotTimerRef.current !== null) {
      window.clearTimeout(nextShotTimerRef.current);
      nextShotTimerRef.current = null;
    }
    recorderRef.current.cancel();
    webcamRecorderRef.current.cancel();
    externalVideoRecorderRef.current.cancel();
    cancelFlashWait();
    isSequenceActiveRef.current = false;
    setCountdownValue(null);
    setHeldCapture(null);
  }, [cancelFlashWait]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  // Transition IDLE -> STANDBY when DSLR Live View becomes ready (never auto-starts capture)
  useEffect(() => {
    if (liveViewReady && phase === 'IDLE') {
      if (!isRetakeMode && captureSlots.length >= requiredCount) {
        setPhase('COMPLETED');
      } else {
        setPhase('STANDBY');
      }
    } else if (!liveViewReady && phase === 'STANDBY') {
      setPhase('IDLE');
    }
  }, [captureSlots.length, isRetakeMode, liveViewReady, phase, requiredCount]);

  const activeSlotIndex = isRetakeMode
    ? retakeSlotIndex
    : Math.min(captureSlots.length, requiredCount - 1);

  const saveSlotResult = useCallback(
    (
      targetIndex: number | null,
      photoAsset?: MediaAsset,
      videoAsset?: MediaAsset
    ): string | null => {
      if (!photoAsset && !videoAsset) return null;
      const now = new Date().toISOString();
      const newSlotId = `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let resolvedId: string | null = null;

      setCaptureSlots((prev) => {
        if (targetIndex !== null && targetIndex >= 0 && targetIndex < prev.length) {
          const old = prev[targetIndex];
          if (old?.video?.url.startsWith('blob:')) {
            URL.revokeObjectURL(old.video.url);
          }
          resolvedId = old.id;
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
        resolvedId = newSlotId;
        const slotEntry: CaptureSlotMedia = {
          slotIndex: prev.length,
          id: newSlotId,
          photo: photoAsset,
          video: videoAsset,
          selectedType: 'photo',
          capturedAt: now,
        };
        return [...prev, slotEntry];
      });
      return resolvedId ?? newSlotId;
    },
    [requiredCount, setCaptureSlots]
  );

  const soundEnabled = !soundMuted && settings.soundEnabled;

  const executeSlotCapture = useCallback(
    async (
      targetIndex: number | null,
      displaySlotNumber: number,
      onSlotComplete: (success: boolean) => void
    ) => {
      // Pre-countdown DSLR Autofocus (both Automatic & Manual procedures)
      if (isDslr && window.cameraAPI?.autofocus) {
        setAfBanner({ state: 'focusing', message: 'FOCUSING...' });
        let afTimer: number | null = null;
        try {
          const afResult = await Promise.race([
            window.cameraAPI.autofocus(),
            new Promise<never>((_, reject) => {
              afTimer = window.setTimeout(
                () => reject(new Error('Autofocus timed out.')),
                6000
              );
            }),
          ]);
          if (afResult.supported && !afResult.locked) {
            isSequenceActiveRef.current = false;
            setAfBanner({
              state: 'failed',
              message: afResult.message || 'Focus Failed — Please Adjust Position',
              retry: () => {
                isSequenceActiveRef.current = true;
                void executeSlotCapture(targetIndex, displaySlotNumber, onSlotComplete);
              },
            });
            return;
          }
          if (afResult.supported && afResult.locked) {
            setAfBanner({ state: 'locked', message: 'FOCUS LOCKED' });
            window.setTimeout(() => {
              setAfBanner((prev) => (prev?.state === 'locked' ? null : prev));
            }, 900);
          } else {
            setAfBanner(null);
          }
        } catch (err) {
          isSequenceActiveRef.current = false;
          const msg = err instanceof Error ? err.message : 'Focus Failed — Please Adjust Position';
          setAfBanner({
            state: 'failed',
            message: `${msg} — Please Adjust Position`,
            retry: () => {
              isSequenceActiveRef.current = true;
              void executeSlotCapture(targetIndex, displaySlotNumber, onSlotComplete);
            },
          });
          return;
        } finally {
          if (afTimer !== null) window.clearTimeout(afTimer);
        }
      }

      let recorderStarted = false;
      let externalRecStarted = false;
      if (useExternalVideoCam && externalVideoStatus === 'ready' && externalVideoRef.current) {
        externalRecStarted = externalVideoRecorderRef.current.start(
          externalVideoRef.current,
          false
        );
      } else if (isDslr) {
        if (canvasRef.current) {
          recorderStarted = recorderRef.current.start(canvasRef.current);
        }
      } else if (isWebcamFlash) {
        if (flashVideoRef.current) {
          recorderStarted = webcamRecorderRef.current.start(
            flashVideoRef.current,
            mirrorPreview
          );
        }
      } else if (videoRef.current) {
        recorderStarted = webcamRecorderRef.current.start(
          videoRef.current,
          mirrorPreview
        );
      }

      setPhase('COUNTDOWN');
      let remaining = effectiveCountdown;
      let hasFired = false;
      setCountdownValue(remaining);
      if (soundEnabled) {
        playCountdownBeep(false, {
          volume: settings.soundVolume,
          preset: settings.soundPreset,
          customUrl: settings.customCountdownSoundUrl,
        });
      }

      timerRef.current = window.setInterval(async () => {
        if (hasFired) return;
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

        hasFired = true;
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
            const api = window.cameraAPI;
            if (!api) {
              throw new Error('Canon EDSDK requires the desktop app (Electron).');
            }
            const rec = await api.capturePhoto();
            if (!rec.dataUrl) {
              throw new Error('Captured DSLR image could not be loaded.');
            }
            photoAsset = {
              id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'photo',
              url: rec.dataUrl,
              mimeType: 'image/jpeg',
              size: rec.fileSize,
              capturedAt: new Date().toISOString(),
            };
          } catch (err) {
            recorderRef.current.cancel();
            externalVideoRecorderRef.current.cancel();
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
        } else if (isWebcamFlash) {
          setSlotFeedback('Waiting for Godox Flash...');
          try {
            const flashEvent = await waitForFlashCapture();
            if (!flashEvent.flashCapturedInFrame) {
              webcamRecorderRef.current.cancel();
              externalVideoRecorderRef.current.cancel();
              setSlotFeedback(null);
              showToast(
                `Flash detected (delta +${flashEvent.delta}), but not clearly captured in video frame.`,
                'error'
              );
              onSlotComplete(false);
              return;
            }
            const videoEl = flashVideoRef.current;
            photoAsset = {
              id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'photo',
              url: flashEvent.dataUrl,
              mimeType: 'image/jpeg',
              width: videoEl?.videoWidth || undefined,
              height: videoEl?.videoHeight || undefined,
              capturedAt: new Date().toISOString(),
            };
          } catch (err) {
            webcamRecorderRef.current.cancel();
            externalVideoRecorderRef.current.cancel();
            setSlotFeedback(null);
            showToast(
              err instanceof Error
                ? err.message
                : 'No flash detected before timeout.',
              'error'
            );
            onSlotComplete(false);
            return;
          }

          if (recorderStarted) {
            const clip = await webcamRecorderRef.current.stop();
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
          const dataUrl = captureFrame(mirrorPreview);
          if (dataUrl) {
            const videoEl = videoRef.current;
            photoAsset = {
              id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'photo',
              url: dataUrl,
              mimeType: 'image/jpeg',
              width: videoEl?.videoWidth || undefined,
              height: videoEl?.videoHeight || undefined,
              capturedAt: new Date().toISOString(),
            };
          }

          if (recorderStarted) {
            await new Promise((r) => window.setTimeout(r, 250));
            const clip = await webcamRecorderRef.current.stop();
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

        if (externalRecStarted && !videoAsset) {
          const extClip = await externalVideoRecorderRef.current.stop();
          if (extClip) {
            videoAsset = {
              id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'video',
              url: extClip.url,
              blob: extClip.blob,
              mimeType: extClip.mimeType,
              duration: extClip.duration,
              width: extClip.width,
              height: extClip.height,
              size: extClip.size,
              capturedAt: new Date().toISOString(),
            };
          }
        }

        if (captureProcedure === 'manual' && !isRetakeMode) {
          if (photoAsset) {
            if (soundEnabled) playSlotCompleteSound(settings.soundVolume);
            setHeldCapture({
              targetIndex,
              displaySlotNumber,
              photoAsset,
              videoAsset,
            });
            isSequenceActiveRef.current = false;
            setPhase('PHOTO_HOLD');
            return;
          }
          showToast('Capture failed. Existing assets preserved.', 'error');
          onSlotComplete(false);
          return;
        }

        const savedSlotId = saveSlotResult(targetIndex, photoAsset, videoAsset);
        if (savedSlotId) {
          if (soundEnabled) playSlotCompleteSound(settings.soundVolume);
          setSlotFeedback(`Slot #${displaySlotNumber} Saved`);
          window.setTimeout(() => setSlotFeedback(null), 1100);
        } else {
          showToast('Capture failed. Existing assets preserved.', 'error');
        }
        onSlotComplete(Boolean(savedSlotId));
      }, 1000);
    },
    [
      canvasRef,
      captureFrame,
      captureProcedure,
      effectiveCountdown,
      externalVideoRef,
      externalVideoStatus,
      flashVideoRef,
      isDslr,
      isRetakeMode,
      isWebcamFlash,
      mirrorPreview,
      saveSlotResult,
      settings.customCountdownSoundUrl,
      settings.customShutterSoundUrl,
      settings.soundPreset,
      settings.soundVolume,
      showToast,
      soundEnabled,
      useExternalVideoCam,
      videoRef,
      waitForFlashCapture,
    ]
  );

  // Automatic Capture: runs all remaining slots sequentially after one Start
  const startAutomaticProcedure = useCallback(() => {
    if (
      !liveViewReady ||
      phase !== 'STANDBY' ||
      isSequenceActiveRef.current ||
      captureSlots.length >= requiredCount
    ) {
      return;
    }

    sessionStartRef.current = Date.now();
    isSequenceActiveRef.current = true;
    const interShotDelayMs = Math.max(750, settings.flashRecycleDelayMs);

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      holdContextRef.current = { isAuto: true, shotsDoneSoFar };
      executeSlotCapture(null, shotsDoneSoFar + 1, (ok) => {
        const nextTotal = ok ? shotsDoneSoFar + 1 : shotsDoneSoFar;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          nextShotTimerRef.current = window.setTimeout(() => {
            nextShotTimerRef.current = null;
            runStep(nextTotal);
          }, interShotDelayMs);
        } else {
          isSequenceActiveRef.current = false;
          setPhase(nextTotal >= requiredCount ? 'COMPLETED' : 'STANDBY');
        }
      });
    };

    runStep(captureSlots.length);
  }, [
    captureSlots.length,
    executeSlotCapture,
    liveViewReady,
    phase,
    requiredCount,
    settings.flashRecycleDelayMs,
  ]);

  // Manual Capture (or Single Slot Retake)
  const triggerManualOrRetakeCapture = useCallback(() => {
    if (
      !liveViewReady ||
      (phase !== 'STANDBY' && phase !== 'WAITING_FOR_NEXT') ||
      isSequenceActiveRef.current
    ) {
      return;
    }

    if (!isRetakeMode && captureSlots.length >= requiredCount) return;

    if (captureSlots.length === 0 || sessionStartRef.current === 0) {
      sessionStartRef.current = Date.now();
    }

    isSequenceActiveRef.current = true;
    const currentDone = captureSlots.length;
    const targetIdx = isRetakeMode ? retakeSlotIndex : null;
    const displayNum = targetIdx !== null ? targetIdx + 1 : currentDone + 1;

    holdContextRef.current = { isAuto: false, shotsDoneSoFar: currentDone };
    executeSlotCapture(targetIdx, displayNum, (ok) => {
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
    captureSlots.length,
    executeSlotCapture,
    isRetakeMode,
    liveViewReady,
    phase,
    requiredCount,
    retakeSlotIndex,
    setRetakeSlotIndex,
  ]);

  // Photo Hold (Manual Procedure): Stay on same slot and wait for manual re-trigger
  const handleHoldRetake = useCallback(() => {
    if (phase !== 'PHOTO_HOLD' || !heldCapture) return;
    setHeldCapture(null);
    isSequenceActiveRef.current = false;
    setSlotFeedback(`Retake Photo ${heldCapture.displaySlotNumber} of ${requiredCount}`);
    window.setTimeout(() => setSlotFeedback(null), 1500);
    setPhase('WAITING_FOR_NEXT');
  }, [heldCapture, phase, requiredCount]);

  // Photo Hold (Canon Webcam Utility + Flash Detection): Accept photo and continue
  const handleHoldContinue = useCallback(() => {
    if (phase !== 'PHOTO_HOLD' || !heldCapture) return;
    const { targetIndex, displaySlotNumber, photoAsset, videoAsset } = heldCapture;
    const { isAuto, shotsDoneSoFar } = holdContextRef.current;

    const savedSlotId = saveSlotResult(targetIndex, photoAsset, videoAsset);
    setHeldCapture(null);

    if (savedSlotId) {
      setSlotFeedback(`Slot #${displaySlotNumber} Accepted`);
      window.setTimeout(() => setSlotFeedback(null), 1100);
    } else {
      showToast('Failed to save slot. Please try again.', 'error');
      setPhase('WAITING_FOR_NEXT');
      return;
    }

    if (isRetakeMode) {
      setRetakeSlotIndex(null);
      setPhase('COMPLETED');
      return;
    }

    const nextTotal = shotsDoneSoFar + 1;
    if (nextTotal >= requiredCount) {
      setPhase('COMPLETED');
      return;
    }

    if (isAuto) {
      const interShotDelayMs = Math.max(750, settings.flashRecycleDelayMs);
      isSequenceActiveRef.current = true;
      holdContextRef.current = { isAuto: true, shotsDoneSoFar: nextTotal };

      const runNext = (done: number) => {
        if (!isSequenceActiveRef.current) return;
        executeSlotCapture(null, done + 1, (ok) => {
          const updated = ok ? done + 1 : done;
          if (updated < requiredCount && isSequenceActiveRef.current) {
            nextShotTimerRef.current = window.setTimeout(() => {
              nextShotTimerRef.current = null;
              runNext(updated);
            }, interShotDelayMs);
          } else {
            isSequenceActiveRef.current = false;
            setPhase(updated >= requiredCount ? 'COMPLETED' : 'STANDBY');
          }
        });
      };

      nextShotTimerRef.current = window.setTimeout(() => {
        nextShotTimerRef.current = null;
        runNext(nextTotal);
      }, interShotDelayMs);
    } else {
      setPhase('WAITING_FOR_NEXT');
    }
  }, [
    executeSlotCapture,
    heldCapture,
    isRetakeMode,
    phase,
    requiredCount,
    saveSlotResult,
    setRetakeSlotIndex,
    settings.flashRecycleDelayMs,
    showToast,
  ]);

  // Record Session History, finish any 3x video loops, & Navigate to Session Review when COMPLETED
  useEffect(() => {
    if (phase !== 'COMPLETED') return;
    if (soundEnabled) playSessionCompleteSound(settings.soundVolume);

    const startedAt = sessionStartRef.current || Date.now();
    const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));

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
    }, 800);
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

  // Remote Mode (Host / Transmitter): sync real-time state to paired smartphone
  useEffect(() => {
    if (!isHostActive) return;
    publishState({
      brandName: settings.brandName,
      eventName: selectedEvent?.name || '',
      templateName: selectedTemplate.name,
      captureProcedure,
      phase,
      countdownValue,
      completedSlots: captureSlots.length,
      requiredCount,
      activeSlotNumber: activeSlotIndex + 1,
      updatedAt: Date.now(),
    });
  }, [
    activeSlotIndex,
    captureProcedure,
    captureSlots.length,
    countdownValue,
    isHostActive,
    phase,
    publishState,
    requiredCount,
    selectedEvent?.name,
    selectedTemplate.name,
    settings.brandName,
  ]);

  // Remote Mode: stream lightweight downscaled live preview frames (~4 FPS) to authenticated phone
  useEffect(() => {
    const isPaired = remoteStatus === 'connected' || remoteStatus === 'active';
    if (!isHostActive || !isPaired || !liveViewReady) return;

    const offscreen = document.createElement('canvas');
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    const timer = window.setInterval(() => {
      const sourceEl = isDslr
        ? canvasRef.current
        : isWebcamFlash
        ? flashVideoRef.current
        : videoRef.current;
      if (!sourceEl) return;

      const srcW =
        sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.width;
      const srcH =
        sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.height;
      if (!srcW || !srcH) return;

      const maxW = 480;
      const scale = Math.min(1, maxW / srcW);
      const dw = Math.max(2, Math.round(srcW * scale));
      const dh = Math.max(2, Math.round(srcH * scale));
      if (offscreen.width !== dw || offscreen.height !== dh) {
        offscreen.width = dw;
        offscreen.height = dh;
      }

      ctx.save();
      if (!isDslr && mirrorPreview) {
        ctx.translate(dw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(sourceEl, 0, 0, dw, dh);
      ctx.restore();

      try {
        const dataUrl = offscreen.toDataURL('image/jpeg', 0.5);
        publishPreviewFrame(dataUrl);
      } catch {
        // Ignore transient tainted/busy canvas frames
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [
    canvasRef,
    flashVideoRef,
    isDslr,
    isHostActive,
    isWebcamFlash,
    liveViewReady,
    mirrorPreview,
    publishPreviewFrame,
    remoteStatus,
    videoRef,
  ]);

  // Remote Mode (Host / Transmitter): route validated smartphone commands to existing handlers
  useEffect(() => {
    if (!isHostActive) {
      registerCommandHandler(null);
      return;
    }

    registerCommandHandler((command) => {
      if (command === 'start_session') {
        if (phase !== 'STANDBY') {
          return { ok: false, message: 'Session is not ready to start.' };
        }
        if (captureProcedure === 'auto') {
          startAutomaticProcedure();
        } else {
          triggerManualOrRetakeCapture();
        }
        return { ok: true, message: 'Session started on laptop.' };
      }
      if (command === 'capture') {
        if (phase !== 'STANDBY' && phase !== 'WAITING_FOR_NEXT') {
          return { ok: false, message: 'Cannot capture right now.' };
        }
        triggerManualOrRetakeCapture();
        return { ok: true, message: 'Capture triggered.' };
      }
      if (command === 'next_photo') {
        if (phase !== 'PHOTO_HOLD') {
          return { ok: false, message: 'No held photo to accept.' };
        }
        handleHoldContinue();
        return { ok: true, message: 'Moved to next photo.' };
      }
      if (command === 'retake') {
        if (phase !== 'PHOTO_HOLD') {
          return { ok: false, message: 'No held photo to retake.' };
        }
        handleHoldRetake();
        return { ok: true, message: 'Retake ready on laptop.' };
      }
      if (command === 'finish_session') {
        navigate('/booth/review');
        return { ok: true, message: 'Opening Session Review.' };
      }
      return { ok: false, message: 'Unknown command.' };
    });

    return () => registerCommandHandler(null);
  }, [
    captureProcedure,
    handleHoldContinue,
    handleHoldRetake,
    isHostActive,
    navigate,
    phase,
    registerCommandHandler,
    startAutomaticProcedure,
    triggerManualOrRetakeCapture,
  ]);

  const showProgressStrip = phase !== 'STANDBY' && phase !== 'IDLE';

  const activeLiveStream: MediaStream | null = isDslr
    ? null
    : ((isWebcamFlash ? flashVideoRef.current : videoRef.current)?.srcObject as MediaStream | null) ??
      null;

  const activeSlotConfig =
    selectedTemplate.slots[activeSlotIndex] || selectedTemplate.slots[0];

  const liveFraming = {
    ...DEFAULT_FRAMING,
    mirror: mirrorPreview,
  };

  const statusFallbackText = isDslr
    ? dslrError || 'Connecting to Canon EOS 7D via Canon EDSDK...'
    : isWebcamFlash
    ? flashError || 'Connecting Canon EOS Webcam Utility...'
    : webcamError || 'Connecting to webcam...';

  return (
    <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-black select-none">
      {/* Full-Screen Live Camera Feed (always mounted once so stream never resets) */}
      {useExternalVideoCam && (
        <video
          ref={externalVideoRef}
          autoPlay
          playsInline
          muted
          className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px opacity-0"
        />
      )}
      {isDslr ? (
        <canvas
          ref={canvasRef}
          style={{ filter: `brightness(${settings.previewBrightness ?? 1.35})` }}
          className={`h-full w-full object-cover ${
            liveViewReady ? 'opacity-100' : 'opacity-20'
          }`}
        />
      ) : isWebcamFlash ? (
        <video
          ref={flashVideoRef}
          autoPlay
          playsInline
          muted
          style={{ filter: `brightness(${settings.previewBrightness ?? 1.35})` }}
          className={`h-full w-full object-cover ${
            mirrorPreview ? '-scale-x-100' : ''
          } ${liveViewReady && liveViewMode === 'fullscreen' ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ filter: `brightness(${settings.previewBrightness ?? 1.35})` }}
          className={`h-full w-full object-cover ${
            mirrorPreview ? '-scale-x-100' : ''
          } ${liveViewReady && liveViewMode === 'fullscreen' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}

      {/* MODE 2: FULL TEMPLATE PREVIEW */}
      {liveViewReady && liveViewMode === 'template' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#181726] px-4 pt-16 pb-24">
          <LiveTemplateStage
            template={selectedTemplate}
            slots={captureSlots}
            activeSlotIndex={activeSlotIndex}
            liveStream={activeLiveStream}
            liveFraming={liveFraming}
            countdownValue={null}
            showFlash={showFlash}
            brandName={settings.brandName}
            fullScreen
          />
        </div>
      )}

      {/* MODE 3: SPLIT VIEW (Dynamic Proportional Layout: Left Template, Right Full Camera + Crop Guide) */}
      {liveViewReady && liveViewMode === 'split' && (
        <div className="absolute inset-0 z-10 flex flex-col md:flex-row items-center justify-center gap-4 bg-[#181726] px-4 pt-16 pb-24">
          <div className="flex shrink-0 items-center justify-center h-[38vh] md:h-full">
            <LiveTemplateStage
              template={selectedTemplate}
              slots={captureSlots}
              activeSlotIndex={activeSlotIndex}
              liveStream={activeLiveStream}
              liveFraming={liveFraming}
              countdownValue={null}
              showFlash={false}
              brandName={settings.brandName}
              fullScreen
            />
          </div>
          <div className="flex flex-1 min-h-0 min-w-0 h-full w-full items-center justify-center">
            <SplitViewCameraPanel
              liveStream={activeLiveStream}
              activeSlot={activeSlotConfig}
              activeSlotNumber={activeSlotIndex + 1}
              mirrorPreview={mirrorPreview}
              previewBrightness={settings.previewBrightness ?? 1.35}
              countdownValue={null}
              showFlash={showFlash}
            />
          </div>
        </div>
      )}

      {/* Subtle Flash Diagnostics Pill (Webcam + Flash mode only) */}
      {isWebcamFlash && liveViewReady && (
        <div className="pointer-events-none absolute top-5 left-20 z-30 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white/90 backdrop-blur-md border border-white/15">
          Flash Mode · {flashDiagnostics.fps} FPS · Lum {flashDiagnostics.currentBrightness}
          {flashDiagnostics.streamFrozen ? ' · STREAM FROZEN' : ''}
        </div>
      )}

      {/* Camera / Adapter Loading or Error Fallback */}
      {!liveViewReady && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 px-4">
          <div className="flex flex-col items-center gap-4 rounded-3xl bg-white/95 px-8 py-8 text-center shadow-2xl max-w-md">
            <p className="text-sm font-medium text-[#25243A]">
              {statusFallbackText}
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={() =>
                isDslr
                  ? reconnect()
                  : isWebcamFlash
                  ? startFlashCamera(selectedDeviceId || undefined)
                  : startCamera(selectedDeviceId || undefined)
              }
            >
              {isDslr ? 'Reconnect DSLR' : 'Retry Camera'}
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

      {/* Subtle Remote Mode Status Pill (only when Host room is active) */}
      {isHostActive && (
        <div className="pointer-events-none absolute top-5 left-20 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white/90 backdrop-blur-md border border-white/15">
          <Wifi
            className={`h-3.5 w-3.5 ${
              remoteStatus === 'connected' || remoteStatus === 'active'
                ? 'text-emerald-400'
                : 'text-[#FDE68A]'
            }`}
          />
          <span>
            {remoteStatus === 'active'
              ? 'Remote Active'
              : remoteStatus === 'connected'
              ? connectedDeviceName || 'Receiver Connected'
              : remoteStatus === 'lost'
              ? 'Connection Lost'
              : 'Waiting for Receiver'}
          </span>
        </div>
      )}

      {/* Top-Right 3-Mode Preview Switcher (always accessible, never resets stream/countdown) */}
      <div className="absolute top-5 right-5 z-40 inline-flex items-center rounded-full bg-black/45 p-1 backdrop-blur-md border border-white/15 shadow-lg">
        {(
          [
            { id: 'fullscreen', label: 'Fullscreen' },
            { id: 'template', label: 'Template' },
            { id: 'split', label: 'Split View' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setLiveViewMode(m.id)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
              liveViewMode === m.id
                ? 'bg-white text-[#25243A] shadow-xs'
                : 'text-white/80 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Subtle Slot Saved / Completion Pill */}
      {(slotFeedback || phase === 'COMPLETED') && (
        <div className="pointer-events-none absolute top-16 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-emerald-500/90 px-4 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md">
          <CheckCircle2 className="h-4 w-4" />
          <span>{phase === 'COMPLETED' ? 'Session Complete!' : slotFeedback}</span>
        </div>
      )}

      {/* Compact DSLR Autofocus Status Pill (FOCUSING... / FOCUS LOCKED / Retry Focus) */}
      {afBanner && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 rounded-full bg-black/55 px-4 py-1.5 text-xs font-bold text-white backdrop-blur-md border border-white/15 shadow-lg">
          <span
            className={
              afBanner.state === 'locked'
                ? 'text-emerald-300'
                : afBanner.state === 'failed'
                ? 'text-amber-300'
                : 'text-[#FDE68A]'
            }
          >
            {afBanner.message}
          </span>
          {afBanner.state === 'failed' && afBanner.retry && (
            <button
              type="button"
              onClick={afBanner.retry}
              className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#25243A] hover:bg-slate-100 cursor-pointer"
            >
              Retry Focus
            </button>
          )}
        </div>
      )}

      {/* STANDBY: Unified Non-Overlapping Horizontal Control Bar */}
      {phase === 'STANDBY' && liveViewReady && (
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
        liveViewReady &&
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

      {/* PHOTO HOLD: Static Preview Overlay with Retake & Continue (Webcam + Flash mode) */}
      {phase === 'PHOTO_HOLD' && heldCapture?.photoAsset && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/90">
          <img
            src={heldCapture.photoAsset.url}
            alt={`Captured Slot #${heldCapture.displaySlotNumber}`}
            className="h-full w-full object-contain"
          />

          {/* Top Slot Pill (subtle translucent) */}
          <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-black/25 px-3.5 py-1 text-[11px] font-semibold tracking-wide text-white/85 backdrop-blur-sm border border-white/10">
            Photo {heldCapture.displaySlotNumber} of {requiredCount} · Preview
          </div>

          {/* Subtle Floating Retake & Next Controls (bottom-right, out of the way) */}
          <div className="absolute right-5 bottom-5 z-40 flex items-center gap-2">
            <button
              type="button"
              onClick={handleHoldRetake}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-black/30 px-4 text-xs font-semibold text-white/95 backdrop-blur-md border border-white/20 transition-colors hover:bg-black/50 active:scale-[0.98] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retake</span>
            </button>
            <button
              type="button"
              onClick={handleHoldContinue}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#FB7185]/80 via-[#A78BFA]/80 to-[#8B5CF6]/80 px-5 text-xs font-semibold text-white backdrop-blur-md border border-white/20 transition-opacity hover:from-[#FB7185] hover:via-[#A78BFA] hover:to-[#8B5CF6] active:scale-[0.98] cursor-pointer"
            >
              <span>Next</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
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
