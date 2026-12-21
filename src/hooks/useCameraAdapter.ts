import { useCallback, useEffect, useRef, useState } from 'react';
import { cameraAdapter } from '../services/cameraAdapter';
import type {
  AdapterCameraState,
  CameraAdapterHealth,
  CameraAdapterStatus,
} from '../types/photobooth';

interface UseCameraAdapterOptions {
  adapterUrl: string;
  adapterToken: string;
  mirrorPreview: boolean;
  enabled?: boolean;
  onFrameDrawn?: () => void;
  onStreamInterrupted?: () => void;
}

export function useCameraAdapter({
  adapterUrl,
  adapterToken,
  mirrorPreview,
  enabled = true,
  onFrameDrawn,
  onStreamInterrupted,
}: UseCameraAdapterOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mirrorRef = useRef(mirrorPreview);
  mirrorRef.current = mirrorPreview;

  const onFrameDrawnRef = useRef(onFrameDrawn);
  onFrameDrawnRef.current = onFrameDrawn;

  const onInterruptedRef = useRef(onStreamInterrupted);
  onInterruptedRef.current = onStreamInterrupted;

  const [health, setHealth] = useState<CameraAdapterHealth | null>(null);
  const [status, setStatus] = useState<CameraAdapterStatus | null>(null);
  const [adapterState, setAdapterState] =
    useState<AdapterCameraState>('CONNECTING_ADAPTER');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [hasFrame, setHasFrame] = useState(false);

  const connect = useCallback(async () => {
    if (!enabled) return;
    setErrorMessage('');
    setAdapterState('CONNECTING_ADAPTER');
    try {
      cameraAdapter.configure(adapterUrl, adapterToken);
      const h = await cameraAdapter.getHealth();
      setHealth(h);

      let st = await cameraAdapter.getStatus();
      setStatus(st);
      setAdapterState(st.state);

      cameraAdapter.connectWebSocket();

      if (st.digiCamControlReachable && !st.liveViewActive) {
        st = await cameraAdapter.startLiveView();
        setStatus(st);
        setAdapterState(st.state);
      }

      if (!st.digiCamControlReachable) {
        setErrorMessage(
          'Local adapter is running, but digiCamControl Web Server (port 5513) is not reachable.'
        );
      } else if (!st.cameraConnected) {
        setErrorMessage(
          'digiCamControl is reachable, but Canon EOS 7D is disconnected.'
        );
      }
    } catch (err) {
      setAdapterState('ADAPTER_UNAVAILABLE');
      setStatus(null);
      setHasFrame(false);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not reach Local Photobooth Adapter (127.0.0.1:5520).'
      );
    }
  }, [adapterToken, adapterUrl, enabled]);

  useEffect(() => {
    if (!enabled) return;
    connect();

    const unsubEvent = cameraAdapter.onEvent((evt, data) => {
      if (evt === 'camera.status' && data) {
        const next = data as CameraAdapterStatus;
        setStatus(next);
        setAdapterState(next.state);
        if (next.lastError && next.state === 'STREAM_ERROR') {
          setErrorMessage(next.lastError);
        } else if (next.liveViewActive) {
          setErrorMessage('');
        }
      } else if (evt === 'liveview.interrupted') {
        onInterruptedRef.current?.();
      } else if (evt === 'ws.error') {
        setErrorMessage('WebSocket connection to Local Photobooth Adapter failed.');
      }
    });

    const unsubFrame = cameraAdapter.onLiveViewFrame(async (blob) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const bmp = await createImageBitmap(blob);
        if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
          canvas.width = bmp.width;
          canvas.height = bmp.height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          if (mirrorRef.current) {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(bmp, 0, 0);
          ctx.restore();
        }
        bmp.close();
        setHasFrame(true);
        setErrorMessage('');
        onFrameDrawnRef.current?.();
      } catch {
        // ignore transient frame decode error
      }
    });

    return () => {
      unsubEvent();
      unsubFrame();
    };
  }, [connect]);

  const liveViewReady = Boolean(
    status?.adapterAvailable &&
      status?.cameraConnected &&
      (status?.liveViewActive || hasFrame)
  );

  return {
    canvasRef,
    health,
    status,
    adapterState,
    errorMessage,
    hasFrame,
    liveViewReady,
    reconnect: connect,
  };
}
