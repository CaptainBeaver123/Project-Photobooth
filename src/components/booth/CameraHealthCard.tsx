import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { CameraStatus } from '../../hooks/useCamera';
import { pickSupportedVideoMimeType } from '../../utils/videoRecorder';

interface CameraHealthCardProps {
  status: CameraStatus;
  stream: MediaStream | null;
  resolution: { width: number; height: number } | null;
}

export const CameraHealthCard: React.FC<CameraHealthCardProps> = ({
  status,
  stream,
  resolution,
}) => {
  const [storageState, setStorageState] = useState<'Available' | 'Limited' | 'Unknown'>(
    'Unknown'
  );
  const [storageDetail, setStorageDetail] = useState<string>('');

  const videoTrack = stream?.getVideoTracks()[0];
  const trackSettings = videoTrack?.getSettings();
  const fps = trackSettings?.frameRate
    ? `${Math.round(trackSettings.frameRate)} fps`
    : null;
  const supportedCodec = pickSupportedVideoMimeType();

  useEffect(() => {
    if (!navigator.storage?.estimate) return;
    navigator.storage
      .estimate()
      .then((est) => {
        if (!est.quota) return;
        const freeMb = Math.round((est.quota - (est.usage || 0)) / (1024 * 1024));
        setStorageState(freeMb < 100 ? 'Limited' : 'Available');
        setStorageDetail(`${freeMb > 1024 ? `${(freeMb / 1024).toFixed(1)} GB` : `${freeMb} MB`} free`);
      })
      .catch(() => setStorageState('Unknown'));
  }, []);

  const cameraReady = status === 'ready';
  const liveReady = cameraReady && Boolean(stream?.active);
  const videoSupported = Boolean(supportedCodec);
  const systemReady = cameraReady && liveReady;

  const items = [
    {
      label: 'Camera',
      value: cameraReady ? 'Ready' : 'Error',
      ok: cameraReady,
      warn: false,
    },
    {
      label: 'Live Preview',
      value: liveReady
        ? resolution
          ? `${resolution.width}×${resolution.height}${fps ? ` · ${fps}` : ''}`
          : 'Ready'
        : 'Error',
      ok: liveReady,
      warn: false,
    },
    {
      label: 'Video Recording',
      value: videoSupported
        ? supportedCodec.includes('mp4')
          ? 'Supported (MP4)'
          : 'Supported (WebM)'
        : 'Unsupported',
      ok: videoSupported,
      warn: !videoSupported,
    },
    {
      label: 'Storage',
      value: storageDetail ? `${storageState} (${storageDetail})` : storageState,
      ok: storageState === 'Available',
      warn: storageState !== 'Available',
    },
    {
      label: 'Capture System',
      value: systemReady ? 'Ready' : 'Error',
      ok: systemReady,
      warn: false,
    },
  ];

  return (
    <div className="rounded-2xl bg-[#FAFAFC] p-3.5 border border-[#25243A]/8 space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[#77768A]">
        Camera Health Check
      </div>
      <div className="space-y-1.5 text-xs">
        {items.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-2">
            <span className="text-[#77768A]">{item.label}</span>
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                item.ok
                  ? 'text-emerald-600'
                  : item.warn
                  ? 'text-amber-600'
                  : 'text-rose-600'
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : item.warn ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span className="truncate max-w-[160px]">{item.value}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
