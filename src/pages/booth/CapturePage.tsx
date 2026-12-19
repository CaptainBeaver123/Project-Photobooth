import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Film,
  FlipHorizontal2,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { LiveTemplateStage } from '../../components/booth/LiveTemplateStage';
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
    setMirrorPreview,
    countdownSeconds,
    setCountdownSeconds,
    soundMuted,
    setSoundMuted,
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
  const [retakeTargetIndex, setRetakeTargetIndex] = useState<number | null>(null);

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

  const activeSlotIndex =
    retakeTargetIndex !== null
      ? retakeTargetIndex
      : Math.min(captureSlots.length, requiredCount - 1);

  const saveSlotResult = useCallback(
    (
      targetIndex: number | null,
      photoAsset?: MediaAsset,
      videoAsset?: MediaAsset
    ) => {
      const now = new Date().toISOString();

      setCaptureSlots((prev) => {
        const slotEntry: CaptureSlotMedia = {
          slotIndex: targetIndex !== null ? targetIndex : prev.length,
          id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          photo: photoAsset,
          video: videoAsset,
          selectedType: 'photo',
          capturedAt: now,
        };

        if (targetIndex !== null && targetIndex >= 0 && targetIndex < prev.length) {
          const old = prev[targetIndex];
          if (old?.video?.url.startsWith('blob:')) {
            URL.revokeObjectURL(old.video.url);
          }
          const copy = [...prev];
          copy[targetIndex] = { ...slotEntry, slotIndex: targetIndex };
          return copy;
        }
        if (prev.length >= requiredCount) return prev;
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
    async (targetIndex: number | null, onSlotComplete: () => void) => {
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
          saveSlotResult(targetIndex, photoAsset, videoAsset);
        } else {
          showToast('Capture failed for this slot. Please retry.', 'error');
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
    if (status !== 'ready' || isCapturing) return;

    const currentCount = captureSlots.length;
    if (retakeTargetIndex === null && currentCount >= requiredCount) return;

    setIsCapturing(true);
    isSequenceActiveRef.current = true;

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      executeSlotCapture(retakeTargetIndex, () => {
        if (retakeTargetIndex !== null) {
          setRetakeTargetIndex(null);
          setIsCapturing(false);
          isSequenceActiveRef.current = false;
          return;
        }

        const nextTotal = shotsDoneSoFar + 1;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), 750);
        } else {
          setIsCapturing(false);
          isSequenceActiveRef.current = false;
        }
      });
    };

    runStep(currentCount);
  }, [
    captureSlots.length,
    executeSlotCapture,
    isCapturing,
    requiredCount,
    retakeTargetIndex,
    status,
  ]);

  const handleSingleSlotWithCountdown = () => {
    if (status !== 'ready' || isCapturing) return;
    if (retakeTargetIndex === null && captureSlots.length >= requiredCount) return;

    setIsCapturing(true);
    isSequenceActiveRef.current = true;
    executeSlotCapture(retakeTargetIndex, () => {
      setRetakeTargetIndex(null);
      setIsCapturing(false);
      isSequenceActiveRef.current = false;
    });
  };

  const handleRetakeSlot = (index: number) => {
    if (isCapturing) return;
    setRetakeTargetIndex(index);
  };

  const handleRetakeAll = () => {
    clearTimers();
    setCaptureSlots((prev) => {
      prev.forEach((s) => {
        if (s.video?.url.startsWith('blob:')) {
          URL.revokeObjectURL(s.video.url);
        }
      });
      return [];
    });
    setRetakeTargetIndex(null);
  };

  const allCaptured = captureSlots.length >= requiredCount && retakeTargetIndex === null;

  return (
    <PastelBackdrop className="lg:h-screen lg:overflow-hidden">
      <Navbar brandName={settings.brandName} />

      {/* Hidden video element backing captureFrame & MediaRecorder */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="pointer-events-none fixed h-1 w-1 opacity-0"
      />

      {/* Full-Screen Kiosk Stage */}
      <main className="relative flex flex-1 flex-col items-center justify-center gap-5 px-4 py-4 lg:h-[calc(100vh-4rem)] lg:py-3">
        {/* LEFT FLOATING OVERLAY: Back, Template Info & Progress */}
        <aside className="w-full max-w-sm lg:w-60 lg:absolute lg:left-6 lg:top-1/2 lg:-translate-y-1/2 z-20 flex flex-col gap-3 rounded-3xl bg-white/80 p-4 backdrop-blur-md border border-[#25243A]/8 shadow-[0_12px_36px_-12px_rgba(37,36,58,0.14)]">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/booth/templates')}
            iconLeft={<ArrowLeft className="h-3.5 w-3.5" />}
            className="w-full justify-start"
          >
            Back to Templates
          </Button>

          <div className="space-y-1.5 px-1">
            <Badge variant="lavender" className="max-w-full truncate">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate">{selectedTemplate.name}</span>
            </Badge>
            <div className="flex items-center justify-between text-xs font-semibold text-[#77768A]">
              <span>Capture Progress</span>
              <span className="text-[#25243A] font-bold">
                {captureSlots.length} / {requiredCount} captures
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#25243A]/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FB7185] to-[#8B5CF6] transition-all duration-300"
                style={{ width: `${(captureSlots.length / requiredCount) * 100}%` }}
              />
            </div>
          </div>

          {captureSlots.length > 0 && (
            <div className="pt-2 border-t border-[#25243A]/8 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#77768A]">Retake Slot</span>
                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={handleRetakeAll}
                  className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:text-rose-600 cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" /> All
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {captureSlots.map((slot, idx) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={isCapturing}
                    onClick={() => handleRetakeSlot(idx)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                      retakeTargetIndex === idx
                        ? 'bg-amber-400 text-[#25243A] border-amber-500'
                        : 'bg-white/90 text-[#25243A] border-[#25243A]/10 hover:border-[#8B5CF6]'
                    }`}
                  >
                    <Film className="h-2.5 w-2.5 text-[#FB7185]" />#{idx + 1}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* CENTERPIECE: Full-Screen Live Template Preview */}
        <section className="flex w-full items-center justify-center lg:px-64">
          {status !== 'ready' ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-3xl bg-white/85 px-8 py-12 text-center backdrop-blur-md border border-[#25243A]/10 shadow-lg">
              <p className="text-sm text-[#77768A]">
                {errorMessage || 'Connecting to camera...'}
              </p>
              <Button
                variant="primary"
                size="sm"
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
              countdownValue={countdownValue}
              showFlash={showFlash}
              brandName={settings.brandName}
              fullScreen
            />
          )}
        </section>

        {/* RIGHT FLOATING OVERLAY: Settings & Capture Controls */}
        <aside className="w-full max-w-sm lg:w-64 lg:absolute lg:right-6 lg:top-1/2 lg:-translate-y-1/2 z-20 flex flex-col gap-3 rounded-3xl bg-white/80 p-4 backdrop-blur-md border border-[#25243A]/8 shadow-[0_12px_36px_-12px_rgba(37,36,58,0.14)]">
          {/* Countdown Selector */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#77768A]">Countdown</span>
            <div className="inline-flex items-center rounded-full bg-[#FAFAFC] p-0.5 border border-[#25243A]/10">
              {([3, 5, 10] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isCapturing}
                  onClick={() => setCountdownSeconds(sec)}
                  className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                    countdownSeconds === sec
                      ? 'bg-[#8B5CF6] text-white'
                      : 'text-[#77768A] hover:text-[#25243A]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Mirror & Sound Toggles */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMirrorPreview(!mirrorPreview)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                mirrorPreview
                  ? 'bg-[#EDE9FE] text-[#6D28D9] border-[#8B5CF6]/30'
                  : 'bg-white/90 text-[#77768A] border-[#25243A]/10'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              Mirror
            </button>

            <button
              type="button"
              onClick={() => setSoundMuted(!soundMuted)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 hover:border-[#8B5CF6]/40 cursor-pointer"
            >
              {soundMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-500" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
              )}
              {soundMuted ? 'Muted' : 'Sound'}
            </button>
          </div>

          {/* Capture Actions */}
          <div className="pt-1 flex flex-col gap-2">
            {!allCaptured ? (
              <>
                <Button
                  variant="primary"
                  size="md"
                  disabled={status !== 'ready' || isCapturing}
                  onClick={startAutoSequence}
                  iconLeft={<Play className="h-3.5 w-3.5 fill-current" />}
                  className="w-full"
                >
                  {retakeTargetIndex !== null
                    ? `Retake Slot #${retakeTargetIndex + 1}`
                    : captureSlots.length === 0
                    ? 'Start Photobooth Capture'
                    : `Resume (${requiredCount - captureSlots.length} left)`}
                </Button>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={status !== 'ready' || isCapturing}
                    onClick={handleSingleSlotWithCountdown}
                    iconLeft={<Camera className="h-3.5 w-3.5" />}
                    className="flex-1"
                  >
                    Single Capture
                  </Button>
                  {isCapturing && (
                    <Button variant="danger" size="sm" onClick={clearTimers}>
                      Stop
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <Button
                variant="primary"
                size="md"
                onClick={() => navigate('/booth/preview')}
                iconRight={<ArrowRight className="h-4 w-4" />}
                className="w-full"
              >
                Choose Output Result
              </Button>
            )}
          </div>
        </aside>
      </main>
    </PastelBackdrop>
  );
};
