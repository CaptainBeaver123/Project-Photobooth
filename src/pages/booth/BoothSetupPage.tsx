import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Plug,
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
import { DslrControlsPanel } from '../../components/booth/DslrControlsPanel';
import { FlashDetectionPanel } from '../../components/booth/FlashDetectionPanel';
import { VideoCameraSourceCard } from '../../components/booth/VideoCameraSourceCard';
import { useBooth } from '../../context/BoothContext';
import { useCamera } from '../../hooks/useCamera';
import { useCanonCamera } from '../../hooks/useCanonCamera';
import { useWebcamFlashCamera } from '../../hooks/useWebcamFlashCamera';
import { DEFAULT_FLASH_DETECTION_CONFIG } from '../../utils/flashDetector';

export const BoothSetupPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    settings,
    updateSettings,
    events,
    selectedEventId,
    setSelectedEventId,
    selectedDeviceId,
    setSelectedDeviceId,
    mirrorPreview,
    setMirrorPreview,
  } = useBooth();

  const [testFlashMode, setTestFlashMode] = useState(false);

  const isDslr = settings.cameraSource === 'dslr';
  const isWebcamFlash = settings.cameraSource === 'webcam_flash';
  const flashConfig = settings.flashDetection || DEFAULT_FLASH_DETECTION_CONFIG;
  const previewBrightness = settings.previewBrightness ?? 1.35;

  const {
    videoRef,
    status: webcamStatus,
    errorMessage: webcamError,
    devices,
    activeDeviceId,
    resolution,
    startCamera,
    switchCamera,
  } = useCamera({
    deviceId: selectedDeviceId,
    enabled: settings.cameraSource === 'webcam',
    onDeviceChange: setSelectedDeviceId,
  });

  const {
    videoRef: flashVideoRef,
    status: flashStatus,
    errorMessage: flashError,
    devices: flashDevices,
    activeDeviceId: flashDeviceId,
    diagnostics: flashDiagnostics,
    startCamera: startFlashCamera,
    switchCamera: switchFlashCamera,
  } = useWebcamFlashCamera({
    deviceId: selectedDeviceId,
    enabled: isWebcamFlash,
    config: flashConfig,
    mirrorPreview,
    testMode: testFlashMode,
    onDeviceChange: setSelectedDeviceId,
  });

  const {
    canvasRef,
    status: dslrStatus,
    errorMessage: dslrError,
    liveViewReady,
    reconnect,
  } = useCanonCamera({
    mirrorPreview,
    enabled: isDslr,
  });

  const activeEvents = events.filter((e) => e.status === 'active');
  const currentDevice = devices.find((d) => d.deviceId === activeDeviceId);
  const canProceed = isDslr
    ? Boolean(dslrStatus.connected)
    : isWebcamFlash
    ? flashStatus === 'ready'
    : webcamStatus === 'ready';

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
              Choose between your built-in/USB Webcam or tethered Canon EOS 7D (Canon EDSDK).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Live Camera Preview */}
          <Card padding="sm" className="lg:col-span-8">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#25243A]/95 flex items-center justify-center">
              {isDslr ? (
                <>
                  <canvas
                    ref={canvasRef}
                    style={{ filter: `brightness(${previewBrightness})` }}
                    className={`h-full w-full object-cover transition-opacity duration-200 ${
                      liveViewReady ? 'opacity-100' : 'opacity-20'
                    }`}
                  />

                  {!liveViewReady && !dslrError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                      <div className="h-10 w-10 animate-spin rounded-full border-3 border-white/25 border-t-[#A78BFA]" />
                      <p className="text-sm font-medium text-white/80">
                        Connecting to Canon EOS 7D Live View (EDSDK)...
                      </p>
                    </div>
                  )}

                  {dslrError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                        <Plug className="h-7 w-7" />
                      </div>
                      <div className="max-w-md">
                        <h3 className="text-lg font-bold">
                          Canon EOS 7D (EDSDK) Unavailable
                        </h3>
                        <p className="mt-1.5 text-sm text-white/75">{dslrError}</p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button
                          variant="primary"
                          size="md"
                          onClick={reconnect}
                          iconLeft={<RefreshCw className="h-4 w-4" />}
                        >
                          Reconnect DSLR
                        </Button>
                        <Button
                          variant="outline"
                          size="md"
                          onClick={() => navigate('/admin/dslr')}
                        >
                          DSLR Settings
                        </Button>
                      </div>
                    </div>
                  )}

                  {dslrStatus.connected && (
                    <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] shadow-sm backdrop-blur-sm">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>{dslrStatus.cameraModel || 'Canon EOS 7D'}</span>
                      {liveViewReady && (
                        <span className="text-[#77768A]">
                          · {dslrStatus.measuredFps.toFixed(0)} FPS
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : isWebcamFlash ? (
                <>
                  <video
                    ref={flashVideoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ filter: `brightness(${previewBrightness})` }}
                    className={`h-full w-full object-cover transition-transform duration-200 ${
                      mirrorPreview ? '-scale-x-100' : ''
                    } ${flashStatus === 'ready' ? 'opacity-100' : 'opacity-0'}`}
                  />

                  {flashStatus === 'initializing' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                      <div className="h-10 w-10 animate-spin rounded-full border-3 border-white/25 border-t-amber-400" />
                      <p className="text-sm font-medium text-white/80">
                        Connecting Canon EOS Webcam Utility...
                      </p>
                    </div>
                  )}

                  {(flashStatus === 'denied' ||
                    flashStatus === 'unavailable' ||
                    flashStatus === 'error') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                        <VideoOff className="h-7 w-7" />
                      </div>
                      <div className="max-w-md">
                        <h3 className="text-lg font-bold">
                          Canon Webcam Utility Unavailable
                        </h3>
                        <p className="mt-1.5 text-sm text-white/75">{flashError}</p>
                      </div>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => startFlashCamera(flashDeviceId || undefined)}
                        iconLeft={<RefreshCw className="h-4 w-4" />}
                      >
                        Retry Video Input
                      </Button>
                    </div>
                  )}

                  {flashStatus === 'ready' && (
                    <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] shadow-sm backdrop-blur-sm">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                      <span>{flashDiagnostics.deviceName || 'Canon Webcam Utility'}</span>
                      <span className="text-[#77768A]">
                        · {flashDiagnostics.fps} FPS · Lum {flashDiagnostics.currentBrightness}
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    style={{ filter: `brightness(${previewBrightness})` }}
                    className={`h-full w-full object-cover transition-transform duration-200 ${
                      mirrorPreview ? '-scale-x-100' : ''
                    } ${webcamStatus === 'ready' ? 'opacity-100' : 'opacity-0'}`}
                  />

                  {webcamStatus === 'initializing' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">
                      <div className="h-10 w-10 animate-spin rounded-full border-3 border-white/25 border-t-[#A78BFA]" />
                      <p className="text-sm font-medium text-white/80">
                        Requesting webcam access...
                      </p>
                    </div>
                  )}

                  {(webcamStatus === 'denied' ||
                    webcamStatus === 'unavailable' ||
                    webcamStatus === 'error') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center text-white">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                        {webcamStatus === 'denied' ? (
                          <ShieldAlert className="h-7 w-7" />
                        ) : (
                          <VideoOff className="h-7 w-7" />
                        )}
                      </div>
                      <div className="max-w-md">
                        <h3 className="text-lg font-bold">
                          {webcamStatus === 'denied'
                            ? 'Camera Permission Needed'
                            : 'Webcam Unavailable'}
                        </h3>
                        <p className="mt-1.5 text-sm text-white/75">{webcamError}</p>
                      </div>
                      <Button
                        variant="primary"
                        size="md"
                        onClick={() => startCamera(activeDeviceId || undefined)}
                        iconLeft={<RefreshCw className="h-4 w-4" />}
                      >
                        Retry Webcam
                      </Button>
                    </div>
                  )}

                  {webcamStatus === 'ready' && (
                    <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#25243A] shadow-sm backdrop-blur-sm">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Webcam Ready</span>
                      {resolution && (
                        <span className="text-[#77768A]">
                          · {resolution.width}×{resolution.height}
                        </span>
                      )}
                    </div>
                  )}
                </>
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
                Switch between Webcam or Canon EOS 7D anytime.
              </p>
            </div>

            {/* Camera Source Toggle */}
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#FAFAFC] p-1 border border-[#25243A]/10">
              <button
                type="button"
                onClick={() => updateSettings({ ...settings, cameraSource: 'webcam' })}
                className={`rounded-xl px-2 py-2 text-[11px] font-semibold transition-all cursor-pointer ${
                  settings.cameraSource === 'webcam'
                    ? 'bg-[#8B5CF6] text-white shadow-xs'
                    : 'text-[#77768A] hover:text-[#25243A]'
                }`}
              >
                Webcam
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ ...settings, cameraSource: 'dslr' })}
                className={`rounded-xl px-2 py-2 text-[11px] font-semibold transition-all cursor-pointer ${
                  isDslr
                    ? 'bg-[#8B5CF6] text-white shadow-xs'
                    : 'text-[#77768A] hover:text-[#25243A]'
                }`}
              >
                Canon 7D
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSettings({ ...settings, cameraSource: 'webcam_flash' })
                }
                className={`rounded-xl px-2 py-2 text-[11px] font-semibold transition-all cursor-pointer ${
                  isWebcamFlash
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-[#77768A] hover:text-[#25243A]'
                }`}
              >
                EOS + Flash
              </button>
            </div>

            {isWebcamFlash ? (
              <>
                {flashDevices.length > 0 ? (
                  <Select
                    label="Canon Webcam Utility Device"
                    value={flashDeviceId || flashDevices[0].deviceId}
                    onChange={(val) => switchFlashCamera(val)}
                    options={flashDevices.map((d) => ({
                      value: d.deviceId,
                      label: d.label,
                    }))}
                  />
                ) : (
                  <div className="rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] p-3.5 text-xs text-[#77768A]">
                    No video input devices listed yet. Allow camera access or open Canon EOS Webcam Utility.
                  </div>
                )}

                <FlashDetectionPanel
                  config={flashConfig}
                  diagnostics={flashDiagnostics}
                  testMode={testFlashMode}
                  onToggleTestMode={() => setTestFlashMode((v) => !v)}
                  onChangeConfig={(next) =>
                    updateSettings({ ...settings, flashDetection: next })
                  }
                />
              </>
            ) : !isDslr ? (
              <>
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

                <div className="rounded-2xl bg-[#FAFAFC] p-3.5 border border-[#25243A]/8 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#77768A]">Permission</span>
                    <span className="font-semibold text-[#25243A] capitalize">
                      {webcamStatus === 'ready' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Granted
                        </span>
                      ) : (
                        webcamStatus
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
              </>
            ) : (
              <>
              <div className="rounded-2xl border border-[#8B5CF6]/20 bg-[#EDE9FE]/30 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[#77768A]">EDSDK State</span>
                  <span className="font-semibold text-[#25243A]">{dslrStatus.state}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#77768A]">USB Session</span>
                  <span className="font-semibold text-[#25243A]">
                    {dslrStatus.connected ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Connected
                      </span>
                    ) : (
                      'Disconnected'
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#77768A]">Live View</span>
                  <span className="font-semibold text-[#25243A]">
                    {liveViewReady ? `${dslrStatus.measuredFps.toFixed(0)} FPS` : 'Waiting'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/admin/dslr')}
                  className="mt-1 inline-flex text-[11px] font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
                >
                  Open Canon EOS 7D EDSDK Settings →
                </button>
              </div>
              <DslrControlsPanel cameraStatus={dslrStatus} />
              </>
            )}

            <VideoCameraSourceCard
              source={settings.videoCameraSource || 'preview'}
              deviceId={settings.videoDeviceId || null}
              durationSeconds={settings.videoDurationSeconds || 5}
              onChangeSource={(videoCameraSource) =>
                updateSettings({ ...settings, videoCameraSource })
              }
              onChangeDevice={(videoDeviceId) =>
                updateSettings({ ...settings, videoDeviceId })
              }
              onChangeDuration={(videoDurationSeconds) =>
                updateSettings({ ...settings, videoDurationSeconds })
              }
            />

            {/* Visual-Only Live Preview Brightness */}
            <div className="rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] px-4 py-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#25243A]">
                  Live Preview Brightness
                </span>
                <span className="font-bold text-[#8B5CF6]">
                  {Math.round(previewBrightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={250}
                step={5}
                value={Math.round(previewBrightness * 100)}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    previewBrightness: Number(e.target.value) / 100,
                  })
                }
                className="w-full accent-[#8B5CF6] cursor-pointer"
              />
              <p className="text-[11px] text-[#77768A]">
                Preview display only — does not affect camera exposure or captured photos.
              </p>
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
                onClick={() =>
                  isDslr ? reconnect() : startCamera(activeDeviceId || undefined)
                }
                iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
                className="w-full"
              >
                {isDslr ? 'Reconnect Adapter' : 'Refresh Webcam'}
              </Button>
            </div>
          </Card>
        </div>
      </main>
    </PastelBackdrop>
  );
};
