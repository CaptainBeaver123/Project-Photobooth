import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus =
  | 'initializing'
  | 'ready'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface VideoDeviceInfo {
  deviceId: string;
  label: string;
}

interface UseCameraOptions {
  deviceId?: string | null;
  enabled?: boolean;
  onDeviceChange?: (deviceId: string) => void;
}

export function useCamera({
  deviceId,
  enabled = true,
  onDeviceChange,
}: UseCameraOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState('');
  const [devices, setDevices] = useState<VideoDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(
    deviceId || null
  );
  const [resolution, setResolution] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setStream(null);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setDevices(cams);
    } catch {
      // ignore
    }
  }, []);

  const startCamera = useCallback(
    async (targetDeviceId?: string) => {
      if (!enabled) {
        stopTracks();
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable');
        setErrorMessage('Browser does not support camera access.');
        return;
      }

      stopTracks();
      setStatus('initializing');
      setErrorMessage('');

      try {
        const constraints: MediaStreamConstraints = {
          video: targetDeviceId
            ? { deviceId: { exact: targetDeviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        };
        const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = mediaStream;
        setStream(mediaStream);

        const track = mediaStream.getVideoTracks()[0];
        const settings = track?.getSettings();
        if (settings?.width && settings?.height) {
          setResolution({ width: settings.width, height: settings.height });
        }
        if (settings?.deviceId) {
          setActiveDeviceId(settings.deviceId);
          onDeviceChange?.(settings.deviceId);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
        setStatus('ready');
        refreshDevices();
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatus('denied');
          setErrorMessage('Camera permission was denied. Please allow camera access in browser settings.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('unavailable');
          setErrorMessage('No webcam detected. Please connect a USB or built-in camera.');
        } else {
          setStatus('error');
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to start webcam.'
          );
        }
      }
    },
    [enabled, onDeviceChange, refreshDevices, stopTracks]
  );

  useEffect(() => {
    if (!enabled) {
      stopTracks();
      return;
    }
    startCamera(deviceId || undefined);
    return () => {
      stopTracks();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const switchCamera = useCallback(
    (nextId: string) => {
      setActiveDeviceId(nextId);
      onDeviceChange?.(nextId);
      startCamera(nextId);
    },
    [onDeviceChange, startCamera]
  );

  const captureFrame = useCallback((mirror = false): string | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.94);
  }, []);

  return {
    videoRef,
    stream,
    status,
    errorMessage,
    devices,
    activeDeviceId,
    resolution,
    startCamera,
    switchCamera,
    captureFrame,
  };
}
