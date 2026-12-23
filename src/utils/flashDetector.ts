import type { FlashDetectionConfig } from '../types/photobooth';

export const DEFAULT_FLASH_DETECTION_CONFIG: FlashDetectionConfig = {
  sensitivity: 0.6,
  brightnessThreshold: 170,
  minBrightnessIncrease: 35,
  cooldownMs: 1500,
  selectionWindowFrames: 6,
  timeoutMs: 8000,
};

export interface BufferedFrame {
  timestamp: number;
  brightness: number;
  overexposedRatio: number;
  underexposedRatio: number;
  canvas: HTMLCanvasElement;
}

export interface FlashDetectionEvent {
  detectedAt: number;
  brightnessBefore: number;
  brightnessAfter: number;
  delta: number;
  selectedFrameTimestamp: number;
  flashCapturedInFrame: boolean;
  dataUrl: string;
}

/**
 * Computes average luminance (0-255) and exposure clipping ratios on a small sample canvas.
 */
export function analyzeFrameLuminance(
  sampleCtx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  sampleW = 96,
  sampleH = 54
): { brightness: number; overexposedRatio: number; underexposedRatio: number } {
  sampleCtx.drawImage(video, 0, 0, sampleW, sampleH);
  const { data } = sampleCtx.getImageData(0, 0, sampleW, sampleH);
  const totalPixels = sampleW * sampleH;

  let sum = 0;
  let over = 0;
  let under = 0;

  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += lum;
    if (lum >= 250) over++;
    else if (lum <= 12) under++;
  }

  return {
    brightness: sum / totalPixels,
    overexposedRatio: over / totalPixels,
    underexposedRatio: under / totalPixels,
  };
}

/**
 * Picks the best flash-lit frame from a window around the detection event.
 * Prefers strong positive brightness increase while penalizing heavily clipped/whiteout frames.
 */
export function selectBestFlashFrame(
  candidates: BufferedFrame[],
  baselineBrightness: number
): BufferedFrame | null {
  if (candidates.length === 0) return null;

  let best: BufferedFrame | null = null;
  let bestScore = -Infinity;

  for (const frame of candidates) {
    const delta = frame.brightness - baselineBrightness;
    // Penalize severe whiteout (> 65% clipped white) or very dark frames
    const clipPenalty = frame.overexposedRatio > 0.65 ? (frame.overexposedRatio - 0.65) * 400 : 0;
    const darkPenalty = frame.underexposedRatio > 0.5 ? (frame.underexposedRatio - 0.5) * 200 : 0;
    const score = delta - clipPenalty - darkPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = frame;
    }
  }

  return best;
}

export class FlashDetectorEngine {
  private baselineWindow: number[] = [];
  private lastTriggerAt = 0;
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;

  constructor() {
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = 96;
    this.sampleCanvas.height = 54;
    const ctx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Could not initialize 2D context for flash detection.');
    }
    this.sampleCtx = ctx;
  }

  reset() {
    this.baselineWindow = [];
    this.lastTriggerAt = 0;
  }

  getBaseline(): number {
    if (this.baselineWindow.length === 0) return 0;
    return (
      this.baselineWindow.reduce((acc, v) => acc + v, 0) /
      this.baselineWindow.length
    );
  }

  evaluate(
    video: HTMLVideoElement,
    config: FlashDetectionConfig,
    now = performance.now()
  ): {
    brightness: number;
    baseline: number;
    delta: number;
    overexposedRatio: number;
    underexposedRatio: number;
    triggered: boolean;
  } {
    const { brightness, overexposedRatio, underexposedRatio } =
      analyzeFrameLuminance(this.sampleCtx, video);

    const baseline =
      this.baselineWindow.length >= 4 ? this.getBaseline() : brightness;
    const delta = brightness - baseline;

    // Sensitivity adjusts the effective minimum increase (higher sensitivity = lower required delta)
    const effectiveMinIncrease =
      config.minBrightnessIncrease * (1.4 - Math.min(1, Math.max(0.1, config.sensitivity)) * 0.8);

    const cooldownReady = now - this.lastTriggerAt >= config.cooldownMs;
    const isSignificantSpike =
      this.baselineWindow.length >= 4 &&
      brightness >= config.brightnessThreshold &&
      delta >= effectiveMinIncrease;

    const triggered = cooldownReady && isSignificantSpike;
    if (triggered) {
      this.lastTriggerAt = now;
    } else {
      // Only update baseline with non-flash frames so the spike doesn't corrupt the average
      this.baselineWindow.push(brightness);
      if (this.baselineWindow.length > 12) {
        this.baselineWindow.shift();
      }
    }

    return {
      brightness,
      baseline,
      delta,
      overexposedRatio,
      underexposedRatio,
      triggered,
    };
  }
}
