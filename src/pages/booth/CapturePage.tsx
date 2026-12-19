import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Film,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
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
  type FramingConfig,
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

  const [liveFraming, setLiveFraming] = useState<FramingConfig>(() => ({
    ...DEFAULT_FRAMING,
    mirror: mirrorPreview,
  }));

  useEffect(() => {
    setLiveFraming((prev) => ({ ...prev, mirror: mirrorPreview }));
  }, [mirrorPreview]);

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
      videoAsset?: MediaAsset,
      capturedFraming?: FramingConfig
    ) => {
      const now = new Date().toISOString();
      // Mirror is already baked into the captured photo & video, so stored framing has mirror: false
      const savedFraming: FramingConfig = capturedFraming
        ? { ...capturedFraming, mirror: false }
        : { ...DEFAULT_FRAMING };

      setCaptureSlots((prev) => {
        const slotEntry: CaptureSlotMedia = {
          slotIndex: targetIndex !== null ? targetIndex : prev.length,
          id: `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          photo: photoAsset,
          video: videoAsset,
          photoFraming: { ...savedFraming },
          videoFraming: { ...savedFraming },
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
      const framingSnapshot = { ...liveFraming };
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
          saveSlotResult(targetIndex, photoAsset, videoAsset, framingSnapshot);
        } else {
          showToast('Capture failed for this slot. Please retry.', 'error');
        }
        onSlotComplete();
      }, 1000);
    },
    [
      countdownSeconds,
      createPhotoAsset,
      liveFraming,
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
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      {/* Hidden video element backing captureFrame & MediaRecorder */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="pointer-events-none fixed h-1 w-1 opacity-0"
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-5 sm:px-8">
        {/* Top bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/booth/templates')}
              iconLeft={<ArrowLeft className="h-3.5 w-3.5" />}
            >
              Templates
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="lavender">
                <Sparkles className="h-3 w-3" /> {selectedTemplate.name}
              </Badge>
              <span className="text-xs font-semibold text-[#77768A]">
                {captureSlots.length} / {requiredCount} captures
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-full bg-white/90 p-1 border border-[#25243A]/10"
              title="Countdown duration"
            >
              {([3, 5, 10] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={isCapturing}
                  onClick={() => setCountdownSeconds(sec)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    countdownSeconds === sec
                      ? 'bg-[#8B5CF6] text-white'
                      : 'text-[#77768A] hover:text-[#25243A]'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMirrorPreview(!mirrorPreview)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 hover:border-[#8B5CF6]/40 cursor-pointer"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
              Mirror
            </button>

            <button
              type="button"
              onClick={() => setSoundMuted(!soundMuted)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 hover:border-[#8B5CF6]/40 cursor-pointer"
            >
              {soundMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-500" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
              )}
              {soundMuted ? 'Muted' : 'Sound'}
            </button>
          </div>
        </div>

        {/* Main Split Layout: Live Template Stage + Framing & Capture Controls */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Main Area: Live Template Preview */}
          <Card className="lg:col-span-7 flex flex-col items-center justify-center bg-white/75 min-h-[460px]">
            {status !== 'ready' ? (
              <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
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
                liveFraming={liveFraming}
                countdownValue={countdownValue}
                showFlash={showFlash}
                brandName={settings.brandName}
              />
            )}
          </Card>

          {/* Supporting Area: Framing Controls + Capture + Retake */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Adjust Your Frame */}
            <Card className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#25243A]">
                  Adjust Your Frame
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setLiveFraming({ ...DEFAULT_FRAMING, mirror: mirrorPreview })
                  }
                  className="text-xs font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLiveFraming((f) => ({
                      ...f,
                      scale: Math.min(2.5, Number((f.scale + 0.15).toFixed(2))),
                    }))
                  }
                  iconLeft={<ZoomIn className="h-3.5 w-3.5" />}
                >
                  Zoom In
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLiveFraming((f) => ({
                      ...f,
                      scale: Math.max(0.8, Number((f.scale - 0.15).toFixed(2))),
                    }))
                  }
                  iconLeft={<ZoomOut className="h-3.5 w-3.5" />}
                >
                  Zoom Out
                </Button>
                <Button
                  variant={liveFraming.fitMode === 'cover' ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() =>
                    setLiveFraming((f) => ({ ...f, fitMode: 'cover' }))
                  }
                  iconLeft={<Maximize2 className="h-3.5 w-3.5" />}
                >
                  Fill Frame
                </Button>
                <Button
                  variant={liveFraming.fitMode === 'contain' ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() =>
                    setLiveFraming((f) => ({ ...f, fitMode: 'contain' }))
                  }
                  iconLeft={<Minimize2 className="h-3.5 w-3.5" />}
                >
                  Fit to Frame
                </Button>
              </div>

              {/* Pan Position */}
              <div className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-3.5 py-2 border border-[#25243A]/8">
                <span className="text-xs font-semibold text-[#77768A]">
                  Position ({liveFraming.scale.toFixed(1)}×)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setLiveFraming((f) => ({
                        ...f,
                        offsetX: Math.max(-40, f.offsetX - 5),
                      }))
                    }
                    className="rounded-lg bg-white p-1.5 border border-[#25243A]/10 hover:border-[#8B5CF6] cursor-pointer"
                    title="Move Left"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLiveFraming((f) => ({
                        ...f,
                        offsetY: Math.max(-40, f.offsetY - 5),
                      }))
                    }
                    className="rounded-lg bg-white p-1.5 border border-[#25243A]/10 hover:border-[#8B5CF6] cursor-pointer"
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLiveFraming((f) => ({
                        ...f,
                        offsetY: Math.min(40, f.offsetY + 5),
                      }))
                    }
                    className="rounded-lg bg-white p-1.5 border border-[#25243A]/10 hover:border-[#8B5CF6] cursor-pointer"
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLiveFraming((f) => ({
                        ...f,
                        offsetX: Math.min(40, f.offsetX + 5),
                      }))
                    }
                    className="rounded-lg bg-white p-1.5 border border-[#25243A]/10 hover:border-[#8B5CF6] cursor-pointer"
                    title="Move Right"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </Card>

            {/* Capture Actions */}
            <Card className="space-y-3">
              {!allCaptured ? (
                <>
                  <Button
                    variant="primary"
                    size="xl"
                    disabled={status !== 'ready' || isCapturing}
                    onClick={startAutoSequence}
                    iconLeft={<Play className="h-4 w-4 fill-current" />}
                    className="w-full"
                  >
                    {retakeTargetIndex !== null
                      ? `Retake Slot #${retakeTargetIndex + 1}`
                      : captureSlots.length === 0
                      ? 'Start Photobooth Capture'
                      : `Resume Sequence (${requiredCount - captureSlots.length} left)`}
                  </Button>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="md"
                      disabled={status !== 'ready' || isCapturing}
                      onClick={handleSingleSlotWithCountdown}
                      iconLeft={<Camera className="h-4 w-4" />}
                      className="flex-1"
                    >
                      Single Capture
                    </Button>
                    {isCapturing && (
                      <Button variant="danger" size="md" onClick={clearTimers}>
                        Stop
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <Button
                  variant="primary"
                  size="xl"
                  onClick={() => navigate('/booth/preview')}
                  iconRight={<ArrowRight className="h-4 w-4" />}
                  className="w-full"
                >
                  Choose Output Result
                </Button>
              )}

              {/* Slot Retake Pills */}
              {captureSlots.length > 0 && (
                <div className="pt-2 border-t border-[#25243A]/8 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#77768A]">
                      Captured Slots (Photo + Video)
                    </span>
                    <button
                      type="button"
                      disabled={isCapturing}
                      onClick={handleRetakeAll}
                      className="inline-flex items-center gap-1 font-semibold text-rose-500 hover:text-rose-600 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" /> Retake All
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {captureSlots.map((slot, idx) => (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={isCapturing}
                        onClick={() => handleRetakeSlot(idx)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                          retakeTargetIndex === idx
                            ? 'bg-amber-400 text-[#25243A] border-amber-500'
                            : 'bg-[#FAFAFC] text-[#25243A] border-[#25243A]/10 hover:border-[#8B5CF6]'
                        }`}
                      >
                        <Film className="h-3 w-3 text-[#FB7185]" />
                        Retake #{idx + 1}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>
        </div>
      </main>
    </PastelBackdrop>
  );
};
