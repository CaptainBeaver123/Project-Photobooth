import React, { useRef, useState } from 'react';
import {
  Activity,
  Aperture,
  Camera,
  CheckCircle2,
  Play,
  RefreshCw,
  Save,
  Video,
  Zap,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { useCameraAdapter } from '../../hooks/useCameraAdapter';
import { cameraAdapter } from '../../services/cameraAdapter';
import { LiveViewStreamRecorder } from '../../utils/liveViewRecorder';

export const AdminDslrPage: React.FC = () => {
  const { settings, updateSettings, mirrorPreview } = useBooth();
  const { showToast } = useToast();

  const [adapterUrl, setAdapterUrl] = useState(settings.cameraAdapterUrl);
  const [adapterToken, setAdapterToken] = useState(settings.cameraAdapterToken);
  const [flashRecycleDelayMs, setFlashRecycleDelayMs] = useState(
    settings.flashRecycleDelayMs
  );

  const [busy, setBusy] = useState(false);
  const [testPhotoUrl, setTestPhotoUrl] = useState<string | null>(null);
  const [testVideoUrl, setTestVideoUrl] = useState<string | null>(null);

  const recorderRef = useRef<LiveViewStreamRecorder>(
    new LiveViewStreamRecorder()
  );

  const {
    canvasRef,
    health,
    status,
    adapterState,
    errorMessage,
    liveViewReady,
    reconnect,
  } = useCameraAdapter({
    adapterUrl: settings.cameraAdapterUrl,
    adapterToken: settings.cameraAdapterToken,
    mirrorPreview,
    onFrameDrawn: () => recorderRef.current.noteFrameReceived(),
    onStreamInterrupted: () => recorderRef.current.noteInterruption(),
  });

  const handleSaveConfig = () => {
    const cleanUrl = adapterUrl.trim() || 'http://127.0.0.1:5520';
    const cleanToken = adapterToken.trim() || 'andra-local-adapter-token';
    cameraAdapter.configure(cleanUrl, cleanToken);
    updateSettings({
      ...settings,
      cameraAdapterUrl: cleanUrl,
      cameraAdapterToken: cleanToken,
      flashRecycleDelayMs: Math.max(300, Number(flashRecycleDelayMs) || 1200),
    });
    showToast('digiCamControl adapter settings saved!', 'success');
    reconnect();
  };

  const handleTestCapture = async () => {
    setBusy(true);
    try {
      const rec = await cameraAdapter.capturePhoto();
      const dataUrl = await cameraAdapter.fetchCapturedImageDataUrl(rec.captureId);
      setTestPhotoUrl(dataUrl);
      showToast('Shutter fired & full-res photo received!', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Test capture failed',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleTestVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !liveViewReady) {
      showToast('Live View must be active first.', 'error');
      return;
    }
    setBusy(true);
    const started = recorderRef.current.start(canvas);
    if (!started) {
      setBusy(false);
      showToast('MediaRecorder failed to start on this browser.', 'error');
      return;
    }
    await new Promise((r) => window.setTimeout(r, 3000));
    const clip = await recorderRef.current.stop();
    setBusy(false);
    if (clip) {
      if (testVideoUrl?.startsWith('blob:')) URL.revokeObjectURL(testVideoUrl);
      setTestVideoUrl(clip.url);
      showToast(`Recorded ${clip.duration}s Live View clip!`, 'success');
    }
  };

  return (
    <AdminLayout
      title="Canon EOS 7D · digiCamControl Live View"
      subtitle="Single authoritative camera protocol: digiCamControl (5513/5514) → Local Adapter (5520) → Vercel."
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={reconnect}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Refresh Status
        </Button>
      }
    >
      <div className="mb-4">
        <Badge variant="lavender">
          <Aperture className="h-3.5 w-3.5" /> digiCamControl Adapter
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Live View & Diagnostics */}
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  liveViewReady
                    ? 'bg-emerald-500 animate-pulse'
                    : status?.adapterAvailable
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
              />
              <span className="text-sm font-bold text-[#25243A]">
                {status?.cameraModel || 'Canon EOS 7D'} · {adapterState}
              </span>
            </div>
            <div className="text-xs font-medium text-[#77768A]">
              {status ? `${status.measuredFps.toFixed(1)} FPS · ${status.framesRelayed} frames` : 'Offline'}
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#25243A] flex items-center justify-center">
            <canvas
              ref={canvasRef}
              className={`h-full w-full object-contain ${
                liveViewReady ? 'opacity-100' : 'opacity-20'
              }`}
            />
            {!liveViewReady && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-white">
                <Camera className="h-8 w-8 text-white/50" />
                <p className="text-xs text-white/75 max-w-md">
                  {errorMessage ||
                    'Run start-adapter.bat on Windows with digiCamControl Web Server (5513) & MJPEG Live View (5514) enabled.'}
                </p>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await cameraAdapter.startLiveView();
                  reconnect();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              iconLeft={<Play className="h-4 w-4" />}
            >
              Ensure Live View
            </Button>

            <Button
              variant="primary"
              size="sm"
              disabled={busy || !status?.digiCamControlReachable}
              onClick={handleTestCapture}
              iconLeft={<Zap className="h-4 w-4" />}
            >
              Test Shutter + Flash
            </Button>

            <Button
              variant="outline"
              size="sm"
              disabled={busy || !liveViewReady}
              onClick={handleTestVideo}
              iconLeft={<Video className="h-4 w-4" />}
            >
              Test 3s Live View Clip
            </Button>
          </div>

          {/* Test Outputs */}
          {(testPhotoUrl || testVideoUrl) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#25243A]/10">
              {testPhotoUrl && (
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#25243A] flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Test DSLR Photo
                  </div>
                  <img
                    src={testPhotoUrl}
                    alt="Test DSLR"
                    className="w-full rounded-xl border border-[#25243A]/10 object-cover aspect-video"
                  />
                </div>
              )}
              {testVideoUrl && (
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#25243A] flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Test Live View Clip
                  </div>
                  <video
                    src={testVideoUrl}
                    controls
                    autoPlay
                    loop
                    muted
                    className="w-full rounded-xl border border-[#25243A]/10 object-cover aspect-video"
                  />
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Adapter Configuration & Health */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#8B5CF6]" />
              Local Adapter Configuration
            </h2>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#25243A]">
                Local Adapter URL
              </span>
              <input
                type="text"
                value={adapterUrl}
                onChange={(e) => setAdapterUrl(e.target.value)}
                placeholder="http://127.0.0.1:5520"
                className="w-full rounded-xl border border-[#25243A]/15 bg-[#FAFAFC] px-3 py-2 text-sm text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#25243A]">
                Adapter Auth Token
              </span>
              <input
                type="text"
                value={adapterToken}
                onChange={(e) => setAdapterToken(e.target.value)}
                placeholder="andra-local-adapter-token"
                className="w-full rounded-xl border border-[#25243A]/15 bg-[#FAFAFC] px-3 py-2 text-sm text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#25243A]">
                Hot-Shoe Flash Recycle Delay (ms)
              </span>
              <input
                type="number"
                value={flashRecycleDelayMs}
                onChange={(e) => setFlashRecycleDelayMs(Number(e.target.value))}
                className="w-full rounded-xl border border-[#25243A]/15 bg-[#FAFAFC] px-3 py-2 text-sm text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
              />
            </label>

            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={handleSaveConfig}
              iconLeft={<Save className="h-4 w-4" />}
            >
              Save &amp; Reconnect
            </Button>
          </Card>

          <Card className="space-y-2.5 text-xs">
            <h3 className="text-sm font-bold text-[#25243A]">
              Pipeline Health Check
            </h3>
            <div className="flex justify-between">
              <span className="text-[#77768A]">Local Adapter (5520)</span>
              <span className="font-semibold text-[#25243A]">
                {health?.ok ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">digiCamControl Web (5513)</span>
              <span className="font-semibold text-[#25243A]">
                {status?.digiCamControlReachable ? 'Reachable' : 'Unreachable'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">MJPEG Stream (5514/live)</span>
              <span className="font-semibold text-[#25243A]">
                {liveViewReady ? `Active (${status?.measuredFps.toFixed(1)} FPS)` : 'Inactive'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">Frames Relayed</span>
              <span className="font-semibold text-[#25243A]">
                {status?.framesRelayed ?? 0}
              </span>
            </div>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
};
