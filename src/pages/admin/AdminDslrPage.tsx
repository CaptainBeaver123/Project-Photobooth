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
import { useCanonCamera } from '../../hooks/useCanonCamera';
import { LiveViewStreamRecorder } from '../../utils/liveViewRecorder';

export const AdminDslrPage: React.FC = () => {
  const { settings, updateSettings, mirrorPreview } = useBooth();
  const { showToast } = useToast();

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
    status,
    errorMessage,
    liveViewReady,
    reconnect,
  } = useCanonCamera({
    mirrorPreview,
    enabled: true,
    onFrameDrawn: () => recorderRef.current.noteFrameReceived(),
  });

  const handleSaveConfig = () => {
    updateSettings({
      ...settings,
      flashRecycleDelayMs: Math.max(300, Number(flashRecycleDelayMs) || 1200),
    });
    showToast('Canon EOS 7D settings saved!', 'success');
  };

  const handleTestCapture = async () => {
    const api = window.cameraAPI;
    if (!api) {
      showToast('Canon EDSDK requires the desktop app (Electron).', 'error');
      return;
    }
    setBusy(true);
    try {
      const rec = await api.capturePhoto();
      if (rec.dataUrl) {
        setTestPhotoUrl(rec.dataUrl);
      }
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
      showToast('MediaRecorder failed to start.', 'error');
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
      title="Canon EOS 7D · Direct Canon EDSDK"
      subtitle="USB tethered Canon EDSDK service managed directly by Electron Main Process."
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={reconnect}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Reconnect DSLR
        </Button>
      }
    >
      <div className="mb-4">
        <Badge variant="lavender">
          <Aperture className="h-3.5 w-3.5" /> Canon EDSDK Native IPC
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  liveViewReady
                    ? 'bg-emerald-500 animate-pulse'
                    : status.connected
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
              />
              <span className="text-sm font-bold text-[#25243A]">
                {status.cameraModel || 'Canon EOS 7D'} · {status.state}
              </span>
            </div>
            <div className="text-xs font-medium text-[#77768A]">
              {liveViewReady ? `${status.measuredFps.toFixed(1)} FPS` : 'Inactive'}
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
                    'Connect Canon EOS 7D via USB with official EDSDK.dll placed in native/canon-camera-service/lib/.'}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !status.connected}
              onClick={async () => {
                setBusy(true);
                try {
                  await window.cameraAPI?.startLiveView();
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Failed', 'error');
                } finally {
                  setBusy(false);
                }
              }}
              iconLeft={<Play className="h-4 w-4" />}
            >
              Start Live View
            </Button>

            <Button
              variant="primary"
              size="sm"
              disabled={busy || !status.connected}
              onClick={handleTestCapture}
              iconLeft={<Zap className="h-4 w-4" />}
            >
              Test Shutter + Godox Flash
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

        <div className="lg:col-span-5 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#8B5CF6]" />
              Flash &amp; Session Settings
            </h2>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#25243A]">
                Godox Flash Recycle Delay (ms)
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
              Save Settings
            </Button>
          </Card>

          <Card className="space-y-2.5 text-xs">
            <h3 className="text-sm font-bold text-[#25243A]">
              Canon EDSDK Status
            </h3>
            <div className="flex justify-between">
              <span className="text-[#77768A]">Desktop IPC</span>
              <span className="font-semibold text-[#25243A]">
                {window.cameraAPI ? 'Available' : 'Browser Mode'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">SDK Initialized</span>
              <span className="font-semibold text-[#25243A]">
                {status.initialized ? 'Yes' : 'No'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">USB Session</span>
              <span className="font-semibold text-[#25243A]">
                {status.connected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77768A]">Live View</span>
              <span className="font-semibold text-[#25243A]">
                {liveViewReady ? `Active (${status.measuredFps.toFixed(1)} FPS)` : 'Inactive'}
              </span>
            </div>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
};
