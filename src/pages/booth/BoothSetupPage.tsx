import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  VideoOff,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Select } from '../../components/ui/Select';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';

export const BoothSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    settings,
    events,
    selectedEventId,
    setSelectedEventId,
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    setMirrorPreview,
    captureMode,
    setCaptureMode,
  } = useBooth();

  const {
    videoRef,
    status,
    errorMessage,
    devices,
    activeDeviceId,
    resolution,
    startCamera,
    switchCamera,
  } = useCamera({
    deviceId: selectedDeviceId,
    onDeviceChange: setSelectedDeviceId,
  });

  const activeEvents = events.filter((e) => e.status === 'active');
  const currentDevice = devices.find((d) => d.deviceId === activeDeviceId);

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-6 sm:px-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Step 1 of 4 · Camera Setup
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Connect &amp; Check Your Camera
            </h1>
            <p className="text-sm text-[#77768A]">
              Select your built-in webcam or external USB camera, adjust mirror mode, and make sure you look great.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Live Camera Preview */}
          <Card padding="sm" className="lg:col-span-8">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#25243A]/95 flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover transition-transform duration-200 ${
                  mirrorPreview ? '-scale-x-100' : ''
                } ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
              />

              {status === 'initializing' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                  <div className="h-10 w-10 animate-spin rounded-full border-3 border-white/25 border-t-[#A78BFA]" />
                  <p className="text-sm font-medium text-white/80">
                    Requesting camera access...
                  </p>
                </div>
              )}

              {(status === 'denied' || status === 'unavailable' || status === 'error') && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                    {status === 'denied' ? (
                      <ShieldAlert className="h-7 w-7" />
                    ) : (
                      <VideoOff className="h-7 w-7" />
                    )}
                  </div>
                  <div className="max-w-md">
                    <h3 className="text-lg font-bold">
                      {status === 'denied'
                        ? 'Camera Permission Needed'
                        : 'Camera Unavailable'}
                    </h3>
                    <p className="mt-1.5 text-sm text-white/75">{errorMessage}</p>
                  </div>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => startCamera(activeDeviceId || undefined)}
                    iconLeft={<RefreshCw className="h-4 w-4" />}
                  >
                    Retry Camera
                  </Button>
                </div>
              )}

              {/* Readiness overlay pill */}
              {status === 'ready' && (
                <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] shadow-sm backdrop-blur-sm">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Camera Ready</span>
                  {resolution && (
                    <span className="text-[#77768A]">
                      · {resolution.width}×{resolution.height}
                    </span>
                  )}
                </div>
              )}
            </div>
          </Card>

          {/* Controls Panel */}
          <Card className="lg:col-span-4 flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-bold text-[#25243A] flex items-center gap-2">
                <Camera className="h-5 w-5 text-[#8B5CF6]" />
                Camera Controls
              </h2>
              <p className="mt-1 text-xs text-[#77768A]">
                Switch cameras anytime without refreshing the page.
              </p>
            </div>

            {devices.length > 0 ? (
              <Select
                label="Video Input Device"
                value={activeDeviceId || devices[0].deviceId}
                onChange={(val) => switchCamera(val)}
                options={devices.map((d) => ({
                  value: d.deviceId,
                  label: d.label,
                }))}
              />
            ) : (
              <div className="rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] p-3.5 text-xs text-[#77768A]">
                No video input devices listed yet. Allow camera access to view available cameras.
              </div>
            )}

            {activeEvents.length > 0 && (
              <Select
                label="Active Event (Optional)"
                value={selectedEventId || ''}
                onChange={(val) => setSelectedEventId(val || null)}
                options={[
                  { value: '', label: 'General Booth Session' },
                  ...activeEvents.map((ev) => ({
                    value: ev.id,
                    label: ev.name,
                  })),
                ]}
              />
            )}

            {/* Capture Mode */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                Capture Mode
              </label>
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#FAFAFC] p-1 border border-[#25243A]/10">
                {(
                  [
                    { value: 'hybrid', label: 'Photo + Video' },
                    { value: 'photo', label: 'Photo' },
                    { value: 'video', label: 'Video' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setCaptureMode(mode.value)}
                    className={`rounded-xl py-2 px-2 text-xs font-bold transition-all cursor-pointer ${
                      captureMode === mode.value
                        ? 'bg-[#25243A] text-white shadow-xs'
                        : 'text-[#77768A] hover:text-[#25243A]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mirror Preview Toggle */}
            <button
              type="button"
              onClick={() => setMirrorPreview(!mirrorPreview)}
              className="flex items-center justify-between rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] px-4 py-3 text-left transition-colors hover:border-[#8B5CF6]/40 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EDE9FE] text-[#8B5CF6]">
                  <FlipHorizontal2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#25243A]">
                    Mirror Preview
                  </div>
                  <div className="text-xs text-[#77768A]">
                    Flip horizontally like a mirror
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${
                  mirrorPreview ? 'bg-[#8B5CF6]' : 'bg-[#25243A]/20'
                }`}
              >
                <span
                  className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                    mirrorPreview ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            {/* Camera Status Summary */}
            <div className="rounded-2xl bg-[#FAFAFC] p-3.5 border border-[#25243A]/8 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">Permission</span>
                <span className="font-semibold text-[#25243A] capitalize">
                  {status === 'ready' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Granted
                    </span>
                  ) : (
                    status
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">Selected Camera</span>
                <span className="font-semibold text-[#25243A] truncate max-w-[170px]">
                  {currentDevice?.label || 'Default Camera'}
                </span>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-2.5">
              <Button
                variant="primary"
                size="lg"
                disabled={status !== 'ready'}
                onClick={() => navigate('/booth/templates')}
                iconRight={<ArrowRight className="h-4 w-4" />}
                className="w-full"
              >
                Choose Template
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => startCamera(activeDeviceId || undefined)}
                iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                className="w-full"
              >
                Refresh Camera Stream
              </Button>
            </div>
          </Card>
        </div>
      </main>
    </PastelBackdrop>
  );
};
