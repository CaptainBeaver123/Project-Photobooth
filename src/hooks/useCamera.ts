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
  deviceId?: string;
  onDeviceChange?: (deviceId: string) => void;
}

export function useCamera({ deviceId, onDeviceChange }: UseCameraOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [status, setStatus] = useState<CameraStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [devices, setDevices] = useState<VideoDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string>(deviceId || '');
  const [resolution, setResolution] = useState<{ width: number; height: number } | null>(
    null
  );

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const allDevices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = allDevices
      .filter((d) => d.kind === 'videoinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Camera ${idx + 1}`,
      }));
    setDevices(videoInputs);
    return videoInputs;
  }, []);

  const startCamera = useCallback(
    async (targetDeviceId?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable');
        setErrorMessage(
          'Camera access is not supported in this browser or requires HTTPS / localhost.'
        );
        return;
      }

      setStatus('initializing');
      setErrorMessage('');
      stopStream();

      const preferredId = targetDeviceId ?? activeDeviceId;

      // Progressive fallback constraints for built-in and external USB cameras
      const constraintCandidates: MediaStreamConstraints[] = preferredId
        ? [
            {
              video: {
                deviceId: { exact: preferredId },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              },
              audio: false,
            },
            {
              video: {
                deviceId: { exact: preferredId },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            {
              video: { deviceId: { exact: preferredId } },
              audio: false,
            },
            { video: true, audio: false },
          ]
        : [
            {
              video: {
                width: { ideal: 1920 },
                height: { ideal: 1080 },
                facingMode: 'user',
              },
              audio: false,
            },
            {
              video: {
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            },
            { video: true, audio: false },
          ];

      let acquiredStream: MediaStream | null = null;
      let lastError: unknown = null;

      for (const constraints of constraintCandidates) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastError = err;
          if (
            err instanceof DOMException &&
            (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')
          ) {
            break;
          }
        }
      }

      if (!acquiredStream) {
        const err = lastError as DOMException | undefined;
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setStatus('denied');
          setErrorMessage(
            'Camera permission was denied. Please allow camera access in your browser address bar and try again.'
          );
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setStatus('unavailable');
          setErrorMessage(
            'No camera was detected. Connect a webcam or USB camera and click Retry.'
          );
        } else if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
          setStatus('error');
          setErrorMessage(
            'Your camera is currently in use by another application. Close other video apps and retry.'
          );
        } else {
          setStatus('error');
          setErrorMessage(
            err?.message || 'Unable to start the camera. Please check your connection.'
          );
        }
        return;
      }

      streamRef.current = acquiredStream;

      const track = acquiredStream.getVideoTracks()[0];
      if (track) {
        const settings = track.getSettings();
        if (settings.deviceId) {
          setActiveDeviceId(settings.deviceId);
          onDeviceChange?.(settings.deviceId);
        }
        if (settings.width && settings.height) {
          setResolution({ width: settings.width, height: settings.height });
        }
        track.onended = () => {
          setStatus('unavailable');
          setErrorMessage('Camera was disconnected. Reconnect your camera and click Retry.');
        };
      }

      if (videoRef.current) {
        videoRef.current.srcObject = acquiredStream;
        try {
          await videoRef.current.play();
        } catch {
          // autoplay might settle on loadedmetadata
        }
      }

      await refreshDevices();
      setStatus('ready');
    },
    [activeDeviceId, onDeviceChange, refreshDevices, stopStream]
  );

  useEffect(() => {
    startCamera(deviceId || undefined);
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!navigator.mediaDevices?.addEventListener) return;
    const handleDeviceChange = () => {
      refreshDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshDevices]);

  const switchCamera = useCallback(
    async (newDeviceId: string) => {
      setActiveDeviceId(newDeviceId);
      onDeviceChange?.(newDeviceId);
      await startCamera(newDeviceId);
    },
    [onDeviceChange, startCamera]
  );

  const captureFrame = useCallback((mirror: boolean): string | null => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.save();
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    return canvas.toDataURL('image/jpeg', 0.94);
  }, []);

  return {
    videoRef,
    stream: streamRef.current,
    status,
    errorMessage,
    devices,
    activeDeviceId,
    resolution,
    startCamera,
    switchCamera,
    stopStream,
    captureFrame,
  };
}
