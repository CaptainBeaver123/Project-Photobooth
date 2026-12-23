import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FLASH_DETECTION_CONFIG,
  FlashDetectorEngine,
  selectBestFlashFrame,
  type BufferedFrame,
  type FlashDetectionEvent,
} from '../utils/flashDetector';
import type { FlashDetectionConfig } from '../types/photobooth';
import type { CameraStatus, VideoDeviceInfo } from './useCamera';

export interface FlashDiagnostics {
  deviceName: string;
  resolution: { width: number; height: number } | null;
  fps: number;
  currentBrightness: number;
  baselineBrightness: number;
  streamFrozen: boolean;
  flashDetected: boolean;
  flashCapturedInFrame: boolean;
  lastEvent: FlashDetectionEvent | null;
}

interface UseWebcamFlashCameraOptions {
  deviceId?: string | null;
  enabled?: boolean;
  config?: FlashDetectionConfig;
  mirrorPreview?: boolean;
  testMode?: boolean;
  onDeviceChange?: (deviceId: string) => void;
  onFlashCaptured?: (event: FlashDetectionEvent) => void;
}

function snapshotVideoToCanvas(
  video: HTMLVideoElement,
  mirror = false
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  const ctx = c.getContext('2d');
  if (ctx) {
    if (mirror) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, c.width, c.height);
  }
  return c;
}

export function useWebcamFlashCamera({
  deviceId,
  enabled = true,
  config = DEFAULT_FLASH_DETECTION_CONFIG,
  mirrorPreview = false,
  testMode = false,
  onDeviceChange,
  onFlashCaptured,
}: UseWebcamFlashCameraOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<FlashDetectorEngine>(new FlashDetectorEngine());
  const configRef = useRef(config);
  configRef.current = config;

  const mirrorRef = useRef(mirrorPreview);
  mirrorRef.current = mirrorPreview;

  const testModeRef = useRef(testMode);
  testModeRef.current = testMode;

  const onFlashCapturedRef = useRef(onFlashCaptured);
  onFlashCapturedRef.current = onFlashCaptured;

  const armedRef = useRef<{
    resolve: (evt: FlashDetectionEvent) => void;
    reject: (err: Error) => void;
    timer: number;
  } | null>(null);

  const pendingWindowRef = useRef<{
    preFrames: BufferedFrame[];
    postFrames: BufferedFrame[];
    remainingPost: number;
    baseline: number;
    detectedAt: number;
    peakBrightness: number;
  } | null>(null);

  const ringBufferRef = useRef<BufferedFrame[]>([]);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState('');
  const [devices, setDevices] = useState<VideoDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(
    deviceId || null
  );
  const [diagnostics, setDiagnostics] = useState<FlashDiagnostics>({
    deviceName: '',
    resolution: null,
    fps: 0,
    currentBrightness: 0,
    baselineBrightness: 0,
    streamFrozen: false,
    flashDetected: false,
    flashCapturedInFrame: false,
    lastEvent: null,
  });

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
      // Prioritize Canon / EOS Webcam Utility labels at top
      cams.sort((a, b) => {
        const score = (l: string) =>
          /eos|canon|webcam utility/i.test(l) ? 0 : 1;
        return score(a.label) - score(b.label);
      });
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
        setErrorMessage('Browser/Electron does not support video input access.');
        return;
      }

      stopTracks();
      setStatus('initializing');
      setErrorMessage('');
      engineRef.current.reset();
      ringBufferRef.current = [];

      try {
        const constraints: MediaStreamConstraints = {
          video: targetDeviceId
            ? {
                deviceId: { exact: targetDeviceId },
                width: { ideal: 1920 },
                height: { ideal: 1080 },
              }
            : { width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        };
        const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = mediaStream;
        setStream(mediaStream);

        const track = mediaStream.getVideoTracks()[0];
        const trackSettings = track?.getSettings();
        const res =
          trackSettings?.width && trackSettings?.height
            ? { width: trackSettings.width, height: trackSettings.height }
            : null;

        if (trackSettings?.deviceId) {
          setActiveDeviceId(trackSettings.deviceId);
          onDeviceChange?.(trackSettings.deviceId);
        }

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }

        setDiagnostics((prev) => ({
          ...prev,
          deviceName: track?.label || 'Video Input Device',
          resolution: res,
          streamFrozen: false,
        }));
        setStatus('ready');
        refreshDevices();
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatus('denied');
          setErrorMessage('Camera permission denied.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('unavailable');
          setErrorMessage(
            'Canon EOS Webcam Utility / video input not found. Check USB connection.'
          );
        } else {
          setStatus('error');
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed to start video input.'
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

  // Continuous luminance monitoring & flash selection loop
  useEffect(() => {
    if (!enabled || status !== 'ready') return;

    let rafId = 0;
    let lastVideoTime = -1;
    let lastAdvanceAt = performance.now();
    let fpsFrames = 0;
    let fpsWindowStart = performance.now();
    let lastDiagUpdate = performance.now();

    const tick = () => {
      const video = videoRef.current;
      const now = performance.now();

      if (video && video.readyState >= 2 && video.videoWidth > 0) {
        const advanced = video.currentTime !== lastVideoTime;
        if (advanced) {
          lastVideoTime = video.currentTime;
          lastAdvanceAt = now;
          fpsFrames++;

          const res = engineRef.current.evaluate(video, configRef.current, now);
          const windowSize = Math.max(2, configRef.current.selectionWindowFrames);

          // If collecting post-flash frames
          if (pendingWindowRef.current) {
            const pw = pendingWindowRef.current;
            pw.postFrames.push({
              timestamp: Date.now(),
              brightness: res.brightness,
              overexposedRatio: res.overexposedRatio,
              underexposedRatio: res.underexposedRatio,
              canvas: snapshotVideoToCanvas(video, mirrorRef.current),
            });
            pw.peakBrightness = Math.max(pw.peakBrightness, res.brightness);
            pw.remainingPost -= 1;

            if (pw.remainingPost <= 0) {
              const allCandidates = [...pw.preFrames, ...pw.postFrames];
              const best = selectBestFlashFrame(allCandidates, pw.baseline);
              pendingWindowRef.current = null;

              if (best) {
                const delta = best.brightness - pw.baseline;
                const flashCapturedInFrame = delta >= 15;
                const dataUrl = best.canvas.toDataURL('image/jpeg', 0.94);
                const event: FlashDetectionEvent = {
                  detectedAt: pw.detectedAt,
                  brightnessBefore: Math.round(pw.baseline),
                  brightnessAfter: Math.round(best.brightness),
                  delta: Math.round(delta),
                  selectedFrameTimestamp: best.timestamp,
                  flashCapturedInFrame,
                  dataUrl,
                };

                setDiagnostics((prev) => ({
                  ...prev,
                  flashDetected: true,
                  flashCapturedInFrame,
                  lastEvent: event,
                }));

                onFlashCapturedRef.current?.(event);

                if (armedRef.current) {
                  const { resolve, timer } = armedRef.current;
                  window.clearTimeout(timer);
                  armedRef.current = null;
                  resolve(event);
                }
              }
            }
          } else {
            // Only keep pre-flash frames in memory while armed or in test mode
            if (armedRef.current || testModeRef.current) {
              const buf = ringBufferRef.current;
              buf.push({
                timestamp: Date.now(),
                brightness: res.brightness,
                overexposedRatio: res.overexposedRatio,
                underexposedRatio: res.underexposedRatio,
                canvas: snapshotVideoToCanvas(video, mirrorRef.current),
              });
              const maxPre = Math.max(2, Math.floor(windowSize / 2));
              while (buf.length > maxPre) buf.shift();

              if (res.triggered) {
                const preFrames = [...buf];
                buf.length = 0;
                pendingWindowRef.current = {
                  preFrames,
                  postFrames: [],
                  remainingPost: Math.max(2, Math.ceil(windowSize / 2)),
                  baseline: res.baseline,
                  detectedAt: Date.now(),
                  peakBrightness: res.brightness,
                };
              }
            }
          }

          if (now - lastDiagUpdate >= 200) {
            lastDiagUpdate = now;
            const elapsed = (now - fpsWindowStart) / 1000;
            const measuredFps = elapsed >= 0.5 ? fpsFrames / elapsed : 0;
            if (elapsed >= 1.0) {
              fpsFrames = 0;
              fpsWindowStart = now;
            }
            setDiagnostics((prev) => ({
              ...prev,
              fps: measuredFps > 0 ? Math.round(measuredFps) : prev.fps,
              currentBrightness: Math.round(res.brightness),
              baselineBrightness: Math.round(res.baseline),
              streamFrozen: false,
            }));
          }
        } else if (now - lastAdvanceAt > 2000) {
          setDiagnostics((prev) =>
            prev.streamFrozen ? prev : { ...prev, streamFrozen: true }
          );
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, status]);

  const switchCamera = useCallback(
    (nextId: string) => {
      setActiveDeviceId(nextId);
      onDeviceChange?.(nextId);
      startCamera(nextId);
    },
    [onDeviceChange, startCamera]
  );

  const waitForFlashCapture = useCallback((): Promise<FlashDetectionEvent> => {
    if (armedRef.current) {
      window.clearTimeout(armedRef.current.timer);
      armedRef.current.reject(new Error('Flash capture restarted.'));
      armedRef.current = null;
    }

    const timeoutMs = configRef.current.timeoutMs || 8000;
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        armedRef.current = null;
        pendingWindowRef.current = null;
        reject(
          new Error(
            'No flash detected in video stream before timeout. Fire the Godox flash or lower the threshold.'
          )
        );
      }, timeoutMs);

      armedRef.current = { resolve, reject, timer };
    });
  }, []);

  const cancelFlashWait = useCallback(() => {
    if (armedRef.current) {
      window.clearTimeout(armedRef.current.timer);
      armedRef.current = null;
    }
    pendingWindowRef.current = null;
  }, []);

  return {
    videoRef,
    stream,
    status,
    errorMessage,
    devices,
    activeDeviceId,
    diagnostics,
    startCamera,
    switchCamera,
    waitForFlashCapture,
    cancelFlashWait,
  };
}
