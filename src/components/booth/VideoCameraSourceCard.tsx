import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Video } from 'lucide-react';
import { Select } from '../ui/Select';
import type { VideoDeviceInfo } from '../../hooks/useCamera';

interface VideoCameraSourceCardProps {
  source: 'preview' | 'external_webcam';
  deviceId: string | null;
  durationSeconds: 3 | 5 | 10;
  onChangeSource: (source: 'preview' | 'external_webcam') => void;
  onChangeDevice: (deviceId: string | null) => void;
  onChangeDuration: (duration: 3 | 5 | 10) => void;
}

export const VideoCameraSourceCard: React.FC<VideoCameraSourceCardProps> = ({
  source,
  deviceId,
  durationSeconds,
  onChangeSource,
  onChangeDevice,
  onChangeDuration,
}) => {
  const [devices, setDevices] = useState<VideoDeviceInfo[]>([]);
  const [scanning, setScanning] = useState(false);

  const scanDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setScanning(true);
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Webcam ${idx + 1}`,
        }));
      setDevices(cams);
      if (source === 'external_webcam' && !deviceId && cams.length > 0) {
        onChangeDevice(cams[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    } finally {
      setScanning(false);
    }
  }, [deviceId, onChangeDevice, source]);

  useEffect(() => {
    if (source === 'external_webcam') {
      scanDevices();
    }
  }, [scanDevices, source]);

  return (
    <div className="rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] p-3.5 text-xs space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-bold text-[#25243A] inline-flex items-center gap-1.5">
          <Video className="h-3.5 w-3.5 text-[#8B5CF6]" />
          Video Camera Source (Optional)
        </span>
        {source === 'external_webcam' && (
          <button
            type="button"
            onClick={scanDevices}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${scanning ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {/* Video Source Selector */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-1 border border-[#25243A]/10">
        <button
          type="button"
          onClick={() => onChangeSource('preview')}
          className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
            source === 'preview'
              ? 'bg-[#8B5CF6] text-white shadow-xs'
              : 'text-[#77768A] hover:text-[#25243A]'
          }`}
        >
          Existing Preview
        </button>
        <button
          type="button"
          onClick={() => onChangeSource('external_webcam')}
          className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
            source === 'external_webcam'
              ? 'bg-[#8B5CF6] text-white shadow-xs'
              : 'text-[#77768A] hover:text-[#25243A]'
          }`}
        >
          External Webcam
        </button>
      </div>

      {/* External Webcam Dropdown */}
      {source === 'external_webcam' && (
        devices.length > 0 ? (
          <Select
            label="External Video Device (e.g. DJI Osmo Pocket)"
            value={deviceId || devices[0].deviceId}
            onChange={(val) => onChangeDevice(val)}
            options={devices.map((d) => ({
              value: d.deviceId,
              label: d.label,
            }))}
          />
        ) : (
          <p className="text-[11px] text-[#77768A]">
            No external webcams detected yet. Connect your USB webcam and click Refresh.
          </p>
        )
      )}

      {/* Video Duration Selector (3s, 5s, 10s only) */}
      <div className="flex items-center justify-between pt-0.5">
        <span className="text-[11px] font-semibold text-[#77768A]">
          Video Duration
        </span>
        <div className="inline-flex items-center gap-1 rounded-full bg-white p-0.5 border border-[#25243A]/10">
          {([3, 5, 10] as const).map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => onChangeDuration(sec)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                durationSeconds === sec
                  ? 'bg-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              {sec}s
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
