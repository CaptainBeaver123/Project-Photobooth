import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Plug,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Select } from '../../components/ui/Select';
import { useBooth } from '../../context/BoothContext';
import { useCameraAdapter } from '../../hooks/useCameraAdapter';

export const BoothSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    settings,
    events,
    selectedEventId,
    setSelectedEventId,
    mirrorPreview,
    setMirrorPreview,
  } = useBooth();

  const {
    canvasRef,
    status,
    adapterState,
    errorMessage,
    liveViewReady,
    reconnect,
  } = useCameraAdapter({
    adapterUrl: settings.cameraAdapterUrl,
    adapterToken: settings.cameraAdapterToken,
    mirrorPreview,
  });

  const activeEvents = events.filter((e) => e.status === 'active');
  const canProceed = Boolean(status?.adapterAvailable && status?.cameraConnected);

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
              Connect &amp; Check Canon EOS 7D
            </h1>
            <p className="text-sm text-[#77768A]">
              Powered by digiCamControl &amp; Local Photobooth Adapter. Check your Live View framing before starting.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Live Camera Preview */}
          <Card padding="sm" className="lg:col-span-8">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#25243A]/95 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className={`h-full w-full object-cover transition-opacity duration-200 ${
                  liveViewReady ? 'opacity-100' : 'opacity-20'
                }`}
              />

              {!liveViewReady && !errorMessage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                  <div className="h-10 w-10 animate-spin rounded-full border-3 border-white/25 border-t-[#A78BFA]" />
                  <p className="text-sm font-medium text-white/80">
                    {adapterState === 'CONNECTING_ADAPTER'
                      ? 'Connecting to Local Photobooth Adapter...'
                      : 'Initializing Canon EOS 7D Live View...'}
                  </p>
                </div>
              )}

              {errorMessage && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                    <Plug className="h-7 w-7" />
                  </div>
                  <div className="max-w-md">
                    <h3 className="text-lg font-bold">
                      {adapterState === 'ADAPTER_UNAVAILABLE'
                        ? 'Local Photobooth Adapter Unavailable'
                        : 'Canon EOS 7D Live View Not Ready'}
                    </h3>
                    <p className="mt-1.5 text-sm text-white/75">{errorMessage}</p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={reconnect}
                      iconLeft={<RefreshCw className="h-4 w-4" />}
                    >
                      Reconnect Adapter
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => navigate('/admin/dslr')}
                    >
                      Adapter Settings
                    </Button>
                  </div>
                </div>
              )}

              {status?.cameraConnected && (
                <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] shadow-sm backdrop-blur-sm">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{status.cameraModel || 'Canon EOS 7D'}</span>
                  {liveViewReady && (
                    <span className="text-[#77768A]">
                      · {status.measuredFps.toFixed(0)} FPS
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
                DSLR Adapter Controls
              </h2>
              <p className="mt-1 text-xs text-[#77768A]">
                digiCamControl controls the camera; the local adapter relays MJPEG Live View.
              </p>
            </div>

            <div className="rounded-2xl border border-[#8B5CF6]/20 bg-[#EDE9FE]/30 p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">Adapter State</span>
                <span className="font-semibold text-[#25243A]">{adapterState}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">digiCamControl (5513)</span>
                <span className="font-semibold text-[#25243A]">
                  {status?.digiCamControlReachable ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Reachable
                    </span>
                  ) : (
                    'Offline'
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">Live View (5514)</span>
                <span className="font-semibold text-[#25243A]">
                  {liveViewReady ? `${status?.measuredFps.toFixed(0) ?? 0} FPS` : 'Waiting'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#77768A]">Flash Recycle</span>
                <span className="font-semibold text-[#25243A]">
                  {(settings.flashRecycleDelayMs / 1000).toFixed(1)}s
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/dslr')}
                className="mt-1 inline-flex text-[11px] font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
              >
                Open digiCamControl Adapter Settings →
              </button>
            </div>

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

            <div className="pt-1 flex flex-col gap-2.5">
              <Button
                variant="primary"
                size="lg"
                disabled={!canProceed}
                onClick={() => navigate('/booth/templates')}
                iconRight={<ArrowRight className="h-4 w-4" />}
                className="w-full"
              >
                Choose Template
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={reconnect}
                iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                className="w-full"
              >
                Reconnect Adapter
              </Button>
            </div>
          </Card>
        </div>
      </main>
    </PastelBackdrop>
  );
};
