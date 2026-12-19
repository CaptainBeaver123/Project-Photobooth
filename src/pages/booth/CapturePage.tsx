import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  FlipHorizontal2,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { playCountdownBeep, playShutterSound } from '../../utils/sound';
import type { CapturedPhoto } from '../../types/photobooth';

export const CapturePage: React.FC = () => {
  const navigate = useNavigate();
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
    capturedPhotos,
    setCapturedPhotos,
  } = useBooth();

  const { videoRef, status, errorMessage, startCamera, captureFrame } =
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

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    isSequenceActiveRef.current = false;
    setIsCapturing(false);
    setCountdownValue(null);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const performShot = useCallback(
    (targetIndex: number | null): boolean => {
      const dataUrl = captureFrame(mirrorPreview);
      if (!dataUrl) return false;

      if (!soundMuted) playShutterSound();
      setShowFlash(true);
      window.setTimeout(() => setShowFlash(false), 420);

      const newPhoto: CapturedPhoto = {
        id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dataUrl,
        capturedAt: new Date().toISOString(),
      };

      setCapturedPhotos((prev) => {
        if (targetIndex !== null && targetIndex >= 0 && targetIndex < prev.length) {
          const copy = [...prev];
          copy[targetIndex] = newPhoto;
          return copy;
        }
        if (prev.length >= requiredCount) return prev;
        return [...prev, newPhoto];
      });

      return true;
    },
    [captureFrame, mirrorPreview, requiredCount, setCapturedPhotos, soundMuted]
  );

  const runSingleCountdown = useCallback(
    (onDone: () => void) => {
      let remaining = countdownSeconds;
      setCountdownValue(remaining);
      if (!soundMuted) playCountdownBeep(false);

      timerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          setCountdownValue(remaining);
          if (!soundMuted) playCountdownBeep(remaining === 1);
        } else {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          setCountdownValue(null);
          onDone();
        }
      }, 1000);
    },
    [countdownSeconds, soundMuted]
  );

  const startAutoSequence = useCallback(() => {
    if (status !== 'ready' || isCapturing) return;

    const currentCount = capturedPhotos.length;
    if (retakeTargetIndex === null && currentCount >= requiredCount) return;

    setIsCapturing(true);
    isSequenceActiveRef.current = true;

    const runStep = (shotsDoneSoFar: number) => {
      if (!isSequenceActiveRef.current) return;

      runSingleCountdown(() => {
        performShot(retakeTargetIndex);

        if (retakeTargetIndex !== null) {
          setRetakeTargetIndex(null);
          setIsCapturing(false);
          isSequenceActiveRef.current = false;
          return;
        }

        const nextTotal = shotsDoneSoFar + 1;
        if (nextTotal < requiredCount && isSequenceActiveRef.current) {
          window.setTimeout(() => runStep(nextTotal), 850);
        } else {
          setIsCapturing(false);
          isSequenceActiveRef.current = false;
        }
      });
    };

    runStep(currentCount);
  }, [
    capturedPhotos.length,
    isCapturing,
    performShot,
    requiredCount,
    retakeTargetIndex,
    runSingleCountdown,
    status,
  ]);

  const handleManualShot = () => {
    if (status !== 'ready' || isCapturing) return;
    if (retakeTargetIndex === null && capturedPhotos.length >= requiredCount) return;
    performShot(retakeTargetIndex);
    setRetakeTargetIndex(null);
  };

  const handleRetakeSlot = (index: number) => {
    if (isCapturing) return;
    setRetakeTargetIndex(index);
  };

  const handleRetakeLatest = () => {
    if (isCapturing || capturedPhotos.length === 0) return;
    setCapturedPhotos((prev) => prev.slice(0, -1));
    setRetakeTargetIndex(null);
  };

  const handleRetakeAll = () => {
    clearTimers();
    setCapturedPhotos([]);
    setRetakeTargetIndex(null);
  };

  const allCaptured = capturedPhotos.length >= requiredCount && retakeTargetIndex === null;

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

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
            <div>
              <div className="flex items-center gap-2">
                <Badge variant="lavender">
                  <Sparkles className="h-3 w-3" /> {selectedTemplate.name}
                </Badge>
                <span className="text-xs font-semibold text-[#77768A]">
                  {capturedPhotos.length} / {requiredCount} photos
                </span>
              </div>
            </div>
          </div>

          {/* Countdown & Sound controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-full bg-white/90 p-1 border border-[#25243A]/10">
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
              title="Toggle mirror"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
              Mirror
            </button>

            <button
              type="button"
              onClick={() => setSoundMuted(!soundMuted)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 hover:border-[#8B5CF6]/40 cursor-pointer"
              title={soundMuted ? 'Unmute sound' : 'Mute sound'}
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

        {/* Main Workspace */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Live Camera Stage */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <Card padding="sm">
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#25243A] flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    mirrorPreview ? '-scale-x-100' : ''
                  }`}
                />

                {status !== 'ready' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#25243A]/90 px-6 text-center text-white">
                    <p className="text-sm text-white/80">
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
                )}

                {/* Countdown Overlay */}
                {countdownValue !== null && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#25243A]/25 backdrop-blur-[1px]">
                    <div className="flex h-32 w-32 items-center justify-center rounded-full bg-white/90 text-6xl font-extrabold text-[#25243A] shadow-2xl border-4 border-[#A78BFA]">
                      {countdownValue}
                    </div>
                  </div>
                )}

                {/* Shutter Flash */}
                {showFlash && (
                  <div className="pointer-events-none absolute inset-0 bg-white animate-flash" />
                )}

                {/* Retake Banner */}
                {retakeTargetIndex !== null && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-4 py-1.5 text-xs font-bold text-[#25243A] shadow-md">
                    Retaking Photo #{retakeTargetIndex + 1}
                  </div>
                )}
              </div>
            </Card>

            {/* Capture Action Bar */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {!allCaptured ? (
                <>
                  <Button
                    variant="primary"
                    size="xl"
                    disabled={status !== 'ready' || isCapturing}
                    onClick={startAutoSequence}
                    iconLeft={<Play className="h-4 w-4 fill-current" />}
                  >
                    {retakeTargetIndex !== null
                      ? `Start Countdown (Shot #${retakeTargetIndex + 1})`
                      : capturedPhotos.length === 0
                      ? 'Start Auto Capture'
                      : `Resume Sequence (${requiredCount - capturedPhotos.length} left)`}
                  </Button>

                  <Button
                    variant="outline"
                    size="lg"
                    disabled={status !== 'ready' || isCapturing}
                    onClick={handleManualShot}
                    iconLeft={<Camera className="h-4 w-4" />}
                  >
                    Manual Shot
                  </Button>

                  {isCapturing && (
                    <Button variant="danger" size="md" onClick={clearTimers}>
                      Stop
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  variant="primary"
                  size="xl"
                  onClick={() => navigate('/booth/preview')}
                  iconRight={<ArrowRight className="h-4 w-4" />}
                >
                  Generate Final Photo
                </Button>
              )}
            </div>
          </div>

          {/* Captured Filmstrip Sidebar */}
          <Card className="lg:col-span-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#25243A]">
                Captured Photos ({capturedPhotos.length}/{requiredCount})
              </h2>
              {capturedPhotos.length > 0 && (
                <button
                  type="button"
                  disabled={isCapturing}
                  onClick={handleRetakeAll}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retake All
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-1 gap-3">
              {Array.from({ length: requiredCount }).map((_, idx) => {
                const photo = capturedPhotos[idx];
                const isSelectedRetake = retakeTargetIndex === idx;
                return (
                  <div
                    key={idx}
                    className={`relative aspect-[4/3] overflow-hidden rounded-2xl border-2 transition-all ${
                      isSelectedRetake
                        ? 'border-amber-400 ring-2 ring-amber-400/30'
                        : photo
                        ? 'border-[#8B5CF6]/40 bg-white'
                        : 'border-dashed border-[#25243A]/15 bg-[#FAFAFC]'
                    }`}
                  >
                    {photo ? (
                      <>
                        <img
                          src={photo.dataUrl}
                          alt={`Captured shot ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/65 to-transparent px-3 py-2">
                          <span className="text-xs font-bold text-white">
                            Shot #{idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={isCapturing}
                            onClick={() => handleRetakeSlot(idx)}
                            className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#25243A] hover:bg-white cursor-pointer"
                          >
                            Retake
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center text-xs font-semibold text-[#77768A]">
                        <span>Pose #{idx + 1}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {capturedPhotos.length > 0 && !allCaptured && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isCapturing}
                onClick={handleRetakeLatest}
                iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
              >
                Undo Latest Photo
              </Button>
            )}

            {allCaptured && (
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate('/booth/preview')}
                iconRight={<ArrowRight className="h-4 w-4" />}
                className="w-full"
              >
                Continue to Preview
              </Button>
            )}
          </Card>
        </div>
      </main>
    </PastelBackdrop>
  );
};
