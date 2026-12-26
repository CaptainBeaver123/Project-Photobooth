import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraStatus } from '../types/photobooth';

interface UseCanonCameraOptions {
  mirrorPreview: boolean;
  enabled?: boolean;
  onFrameDrawn?: () => void;
}

const DEFAULT_STATUS: CameraStatus = {
  state: 'DISCONNECTED',
  initialized: false,
  connected: false,
  liveViewActive: false,
  cameraModel: 'Canon EOS 7D',
  portName: '',
  measuredFps: 0,
  lastCaptureAt: null,
  lastError: null,
};

export function useCanonCamera({
  mirrorPreview,
  enabled = true,
  onFrameDrawn,
}: UseCanonCameraOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mirrorRef = useRef(mirrorPreview);
  mirrorRef.current = mirrorPreview;

  const onFrameDrawnRef = useRef(onFrameDrawn);
  onFrameDrawnRef.current = onFrameDrawn;

  const [status, setStatus] = useState<CameraStatus>(DEFAULT_STATUS);
  const [errorMessage, setErrorMessage] = useState('');
  const [hasFrame, setHasFrame] = useState(false);

  const connect = useCallback(async () => {
    if (!enabled) return;
    setErrorMessage('');
    const api = window.cameraAPI;
    if (!api) {
      setStatus({ ...DEFAULT_STATUS, state: 'ERROR', lastError: 'Canon EDSDK requires the Photobooth by Encang desktop app (Electron).' });
      setErrorMessage('Canon EDSDK requires the Photobooth by Encang desktop app (Electron).');
      return;
    }

    try {
      await api.initialize();
      const st = await api.connect('0');
      setStatus(st);
      if (st.connected && !st.liveViewActive) {
        await api.startLiveView();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect Canon EOS 7D via EDSDK.';
      setErrorMessage(msg);
      setStatus((prev) => ({ ...prev, state: 'ERROR', lastError: msg }));
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const api = window.cameraAPI;
    if (!api) {
      setErrorMessage('Canon EDSDK requires the Photobooth by Encang desktop app (Electron).');
      return;
    }

    connect();

    const unsubStatus = api.onStatusChanged((next) => {
      setStatus(next);
      if (next.lastError && next.state === 'ERROR') {
        setErrorMessage(next.lastError);
      } else if (next.liveViewActive) {
        setErrorMessage('');
      }
    });

    const unsubErr = api.onError((err) => {
      if (err?.message) setErrorMessage(err.message);
    });

    const unsubFrame = api.onLiveViewFrame((base64Jpeg) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const img = new Image();
      img.onload = () => {
        if (canvas.width !== img.width || canvas.height !== img.height) {
          canvas.width = img.width;
          canvas.height = img.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          if (mirrorRef.current) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(img, 0, 0);
          ctx.restore();
        }
        setHasFrame(true);
        setErrorMessage('');
        onFrameDrawnRef.current?.();
      };
      img.src = `data:image/jpeg;base64,${base64Jpeg}`;
    });

    return () => {
      unsubStatus();
      unsubErr();
      unsubFrame();
    };
  }, [connect, enabled]);

  const liveViewReady = Boolean(status.connected && (status.liveViewActive || hasFrame));

  return {
    canvasRef,
    status,
    errorMessage,
    hasFrame,
    liveViewReady,
    reconnect: connect,
  };
}
