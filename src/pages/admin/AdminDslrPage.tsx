import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Plug,
  PowerOff,
  RefreshCw,
  Sliders,
  Video,
  Zap,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { dslrBridge } from '../../services/dslrBridge';
import { LiveViewStreamRecorder } from '../../utils/liveViewRecorder';
import type {
  DslrCameraSettings,
  DslrStatusSnapshot,
} from '../../types/photobooth';

export const AdminDslrPage: React.FC = () => {
  const { settings, updateSettings } = useBooth();
  const { showToast } = useToast();

  const [bridgeUrl, setBridgeUrl] = useState(settings.dslrBridgeUrl);
  const [bridgeToken, setBridgeToken] = useState(settings.dslrBridgeToken);
  const [recycleDelay, setRecycleDelay] = useState(settings.flashRecycleDelayMs);
  const [cameraSource, setCameraSource] = useState<'webcam' | 'dslr'>(
    settings.cameraSource
  );

  const [status, setStatus] = useState<DslrStatusSnapshot | null>(null);
  const [bridgeReachable, setBridgeReachable] = useState<boolean>(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [testImageUrl, setTestImageUrl] = useState<string>('');
  const [testVideoUrl, setTestVideoUrl] = useState<string>('');
  const [dslrProps, setDslrProps] = useState<DslrCameraSettings>({});

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<LiveViewStreamRecorder>(new LiveViewStreamRecorder());

  const syncBridgeConfig = () => {
    dslrBridge.configure(bridgeUrl, bridgeToken);
  };

  const refreshStatus = async () => {
    syncBridgeConfig();
    try {
      const snap = await dslrBridge.getStatus();
      setStatus(snap);
      setBridgeReachable(true);
      if (snap.connected) {
        dslrBridge.connectWebSocket();
        dslrBridge.getSettings().then(setDslrProps).catch(() => {});
      }
    } catch {
      setBridgeReachable(false);
      setStatus(null);
    }
  };

  useEffect(() => {
    refreshStatus();

    const unsubEvent = dslrBridge.onEvent((evt, data) => {
      if (evt === 'camera.status' && data) {
        setStatus(data as DslrStatusSnapshot);
        setBridgeReachable(true);
      } else if (evt === 'ws.disconnected') {
        setBridgeReachable(false);
      }
    });

    const unsubFrame = dslrBridge.onLiveViewFrame(async (blob) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const bitmap = await createImageBitmap(blob);
        if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
        }
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(bitmap, 0, 0);
        bitmap.close();
        recorderRef.current.noteFrameReceived();
      } catch {
        // ignore frame decode error
      }
    });

    return () => {
      unsubEvent();
      unsubFrame();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveBridgeSettings = () => {
    updateSettings({
      ...settings,
      cameraSource,
      dslrBridgeUrl: bridgeUrl.trim(),
      dslrBridgeToken: bridgeToken.trim(),
      flashRecycleDelayMs: Math.max(0, Number(recycleDelay) || 1200),
    });
    syncBridgeConfig();
    showToast('DSLR bridge configuration saved!', 'success');
    refreshStatus();
  };

  const runAction = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      syncBridgeConfig();
      await fn();
    } catch (err) {
      showToast(err instanceof Error ? err.message : `${label} failed`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleTestShutter = () =>
    runAction('Test Shutter', async () => {
      const rec = await dslrBridge.capturePhoto();
      const dataUrl = await dslrBridge.fetchCapturedImageDataUrl(rec.captureId);
      setTestImageUrl(dataUrl);
      showToast(
        `DSLR shutter captured & transferred (${Math.round((rec.fileSize || 0) / 1024)} KB)!`,
        'success'
      );
      await refreshStatus();
    });

  const handleTestVideo = () =>
    runAction('Test Video', async () => {
      const canvas = canvasRef.current;
      if (!canvas || !status?.liveViewActive) {
        throw new Error('Start Live View first to test Live View video recording.');
      }
      if (!recorderRef.current.start(canvas)) {
        throw new Error('MediaRecorder could not start on Live View canvas.');
      }
      showToast('Recording 3s Live View test clip...', 'info');
      await new Promise((r) => setTimeout(r, 3000));
      const clip = await recorderRef.current.stop();
      if (!clip) {
        throw new Error('No Live View frames were captured.');
      }
      if (testVideoUrl) URL.revokeObjectURL(testVideoUrl);
      setTestVideoUrl(clip.url);
      showToast(`Live View video recorded (${clip.frameCount} frames)!`, 'success');
    });

  return (
    <AdminLayout
      title="Canon EOS 7D DSLR Bridge"
      subtitle="Configure tethered USB DSLR connection, Live View streaming, hot-shoe flash delay, and test captures."
      actions={
        <Button
          variant="outline"
          size="md"
          onClick={refreshStatus}
          iconLeft={<RefreshCw className="h-4 w-4" />}
        >
          Refresh Bridge
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Status, Live View & Hardware Controls */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-[#8B5CF6]" />
                <h2 className="text-base font-bold text-[#25243A]">
                  {status?.cameraModel || 'Canon EOS 7D'}
                </h2>
              </div>
              <Badge variant={bridgeReachable && status?.connected ? 'mint' : 'neutral'}>
                {bridgeReachable
                  ? status?.state || 'DISCONNECTED'
                  : 'Bridge Offline'}
              </Badge>
            </div>

            {!bridgeReachable && (
              <div className="rounded-2xl bg-amber-50 p-4 text-xs text-amber-900 border border-amber-200 leading-relaxed">
                <strong>Local Windows Bridge not detected at {bridgeUrl}.</strong>{' '}
                Run <code className="font-mono">bridge-windows/start-bridge.bat</code> on the Windows PC connected to your Canon EOS 7D via USB. See{' '}
                <code className="font-mono">bridge-windows/README.md</code> for EDSDK setup.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
                <div className="text-[#77768A]">Connection</div>
                <div className="mt-0.5 font-bold text-[#25243A]">
                  {status?.connected ? 'Connected' : 'Disconnected'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
                <div className="text-[#77768A]">Live View</div>
                <div className="mt-0.5 font-bold text-[#25243A]">
                  {status?.liveViewActive ? 'Active' : 'Inactive'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
                <div className="text-[#77768A]">Live View FPS</div>
                <div className="mt-0.5 font-bold text-[#25243A]">
                  {status?.measuredFps ? `${status.measuredFps} fps` : '—'}
                </div>
              </div>
              <div className="rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
                <div className="text-[#77768A]">Last Capture</div>
                <div className="mt-0.5 font-bold text-[#25243A] truncate">
                  {status?.lastCaptureId || 'None'}
                </div>
              </div>
            </div>

            {status?.lastError && (
              <div className="rounded-2xl bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 border border-rose-200">
                Last Error: {status.lastError}
              </div>
            )}

            {/* Hardware Action Buttons */}
            <div className="flex flex-wrap gap-2">
              {!status?.connected ? (
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy === 'Connect'}
                  onClick={() =>
                    runAction('Connect', async () => {
                      const snap = await dslrBridge.connect();
                      setStatus(snap);
                      dslrBridge.connectWebSocket();
                      showToast('Canon EOS 7D connected!', 'success');
                    })
                  }
                  iconLeft={<Plug className="h-3.5 w-3.5" />}
                >
                  Connect EOS 7D
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  loading={busy === 'Disconnect'}
                  onClick={() =>
                    runAction('Disconnect', async () => {
                      const snap = await dslrBridge.disconnect();
                      setStatus(snap);
                      showToast('EOS 7D disconnected.', 'info');
                    })
                  }
                  iconLeft={<PowerOff className="h-3.5 w-3.5" />}
                >
                  Disconnect
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                disabled={!status?.connected}
                loading={busy === 'Live View'}
                onClick={() =>
                  runAction('Live View', async () => {
                    const snap = status?.liveViewActive
                      ? await dslrBridge.stopLiveView()
                      : await dslrBridge.startLiveView();
                    setStatus(snap);
                  })
                }
                iconLeft={<Video className="h-3.5 w-3.5" />}
              >
                {status?.liveViewActive ? 'Stop Live View' : 'Start Live View'}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                disabled={!status?.connected}
                loading={busy === 'Test Shutter'}
                onClick={handleTestShutter}
                iconLeft={<Camera className="h-3.5 w-3.5" />}
              >
                Test Shutter &amp; Transfer
              </Button>

              <Button
                variant="outline"
                size="sm"
                disabled={!status?.liveViewActive}
                loading={busy === 'Test Video'}
                onClick={handleTestVideo}
                iconLeft={<Video className="h-3.5 w-3.5" />}
              >
                Test 3s Video
              </Button>
            </div>

            {/* Live View Preview Canvas */}
            <div className="aspect-video w-full overflow-hidden rounded-2xl bg-[#181726] flex items-center justify-center border border-[#25243A]/10">
              <canvas
                ref={canvasRef}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            {(testImageUrl || testVideoUrl) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {testImageUrl && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#25243A] flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Last DSLR Sensor Photo
                    </div>
                    <img
                      src={testImageUrl}
                      alt="DSLR test capture"
                      className="w-full rounded-xl border border-[#25243A]/10"
                    />
                  </div>
                )}
                {testVideoUrl && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#25243A] flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Last Live View Test Clip
                    </div>
                    <video
                      src={testVideoUrl}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full rounded-xl border border-[#25243A]/10"
                    />
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Bridge Config, Flash Checklist & EDSDK Exposure Settings */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A]">
              Camera Source &amp; Bridge Settings
            </h2>

            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#FAFAFC] p-1 border border-[#25243A]/10">
              <button
                type="button"
                onClick={() => setCameraSource('webcam')}
                className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                  cameraSource === 'webcam'
                    ? 'bg-[#25243A] text-white'
                    : 'text-[#77768A]'
                }`}
              >
                Browser Webcam
              </button>
              <button
                type="button"
                onClick={() => setCameraSource('dslr')}
                className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                  cameraSource === 'dslr'
                    ? 'bg-[#8B5CF6] text-white'
                    : 'text-[#77768A]'
                }`}
              >
                Canon EOS 7D (DSLR)
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Windows Bridge URL
              </label>
              <input
                type="text"
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Bridge Auth Token
              </label>
              <input
                type="password"
                value={bridgeToken}
                onChange={(e) => setBridgeToken(e.target.value)}
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Hot-Shoe Flash Recycle Delay (ms)
              </label>
              <input
                type="number"
                min={0}
                max={5000}
                step={100}
                value={recycleDelay}
                onChange={(e) => setRecycleDelay(Number(e.target.value))}
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2 text-sm"
              />
            </div>

            <Button
              variant="primary"
              className="w-full"
              onClick={handleSaveBridgeSettings}
            >
              Save Bridge Configuration
            </Button>
          </Card>

          {/* External Hot-Shoe Flash Verification Guide */}
          <Card className="space-y-3">
            <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-500" /> Hot-Shoe Flash Checklist
            </h2>
            <ul className="space-y-1.5 text-xs text-[#77768A] list-disc pl-4">
              <li>Mount the external flash securely onto the EOS 7D hot shoe.</li>
              <li>Set EOS 7D dial to <strong>M (Manual)</strong> with shutter speed ≤ <strong>1/250s</strong> (sync limit).</li>
              <li>Click <strong>Test Shutter &amp; Transfer</strong> to physically verify flash sync.</li>
              <li>Set Flash Recycle Delay above so Automatic Capture waits between shots.</li>
            </ul>
          </Card>

          {/* EDSDK Camera Settings */}
          {status?.connected && (
            <Card className="space-y-3">
              <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#8B5CF6]" /> EDSDK Properties (Raw Codes)
              </h2>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    ['iso', 'ISO'],
                    ['shutterSpeed', 'Shutter (Tv)'],
                    ['aperture', 'Aperture (Av)'],
                    ['exposureCompensation', 'Exp Comp'],
                    ['whiteBalance', 'White Balance'],
                    ['imageQuality', 'Image Quality'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="block text-[#77768A] mb-1">{label}</label>
                    <input
                      type="number"
                      value={dslrProps[key] ?? ''}
                      onChange={(e) =>
                        setDslrProps({
                          ...dslrProps,
                          [key]: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      className="w-full rounded-xl border border-[#25243A]/12 px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() =>
                  runAction('Update DSLR Settings', async () => {
                    const updated = await dslrBridge.updateSettings(dslrProps);
                    setDslrProps(updated);
                    showToast('DSLR settings applied!', 'success');
                  })
                }
              >
                Apply DSLR Settings
              </Button>
            </Card>
          )}
        </div>
      </div>
    </AdminLayout>
  );
};
