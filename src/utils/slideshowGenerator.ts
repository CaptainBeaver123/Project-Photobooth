import { pickSupportedVideoMimeType } from './videoRecorder';

export type SlideshowTransition = 'fade' | 'slide' | 'none';
export type SlideshowAspect = '9:16' | '16:9' | '1:1';
export type SlideshowStyle =
  | 'Clean & Minimal'
  | 'Colorful Memories'
  | 'Film / Vintage'
  | 'Modern Event Recap';

export interface SlideshowOptions {
  photoUrls: string[];
  durationPerPhoto: 2 | 3 | 5;
  transition: SlideshowTransition;
  aspectRatio: SlideshowAspect;
  style: SlideshowStyle;
  includeIntroOutro: boolean;
  caption?: string;
  brandName?: string;
  audioFile?: File | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface SlideshowResult {
  blob: Blob;
  url: string;
  mimeType: string;
  duration: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function getDimensions(aspect: SlideshowAspect): { width: number; height: number } {
  if (aspect === '9:16') return { width: 720, height: 1280 };
  if (aspect === '16:9') return { width: 1280, height: 720 };
  return { width: 900, height: 900 };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height;
  const targetRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (imgRatio > targetRatio) {
    sw = img.height * targetRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / targetRatio;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export async function generateSlideshowVideo(
  options: SlideshowOptions
): Promise<SlideshowResult> {
  const {
    photoUrls,
    durationPerPhoto,
    transition,
    aspectRatio,
    style,
    includeIntroOutro,
    caption,
    brandName = 'Photobooth by Encang',
    audioFile,
    onProgress,
    signal,
  } = options;

  if (photoUrls.length === 0) {
    throw new Error('Select at least one photo to create a slideshow.');
  }

  const mimeType = pickSupportedVideoMimeType();
  if (!mimeType) {
    throw new Error('Video generation is not supported in this browser.');
  }

  const { width, height } = getDimensions(aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  const images = await Promise.all(photoUrls.map(loadImage));

  const introSec = includeIntroOutro ? 1.8 : 0;
  const outroSec = includeIntroOutro ? 1.8 : 0;
  const totalPhotosSec = images.length * durationPerPhoto;
  const totalSec = introSec + totalPhotosSec + outroSec;
  const totalMs = totalSec * 1000;

  const stream = canvas.captureStream(30);

  // Optional user-uploaded background audio
  let audioEl: HTMLAudioElement | null = null;
  let audioCtx: AudioContext | null = null;
  let audioUrl: string | null = null;

  if (audioFile) {
    try {
      audioUrl = URL.createObjectURL(audioFile);
      audioEl = new Audio(audioUrl);
      audioEl.loop = true;
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(audioEl);
      const dest = audioCtx.createMediaStreamDestination();
      source.connect(dest);
      const audioTrack = dest.stream.getAudioTracks()[0];
      if (audioTrack) stream.addTrack(audioTrack);
      await audioEl.play();
    } catch {
      // Proceed silently without audio if blocked
    }
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const styleBg: Record<SlideshowStyle, string> = {
    'Clean & Minimal': '#FAFAFC',
    'Colorful Memories': '#F5F3FF',
    'Film / Vintage': '#25243A',
    'Modern Event Recap': '#F0F9FF',
  };

  const isDark = style === 'Film / Vintage';
  const textColor = isDark ? '#FAFAFC' : '#25243A';
  const pad = Math.round(Math.min(width, height) * 0.08);
  const frameW = width - pad * 2;
  const frameH = height - pad * 2 - 70;

  return new Promise<SlideshowResult>((resolve, reject) => {
    let rafId = 0;
    const startTime = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((t) => t.stop());
      if (audioEl) {
        audioEl.pause();
        audioEl.src = '';
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (audioCtx) audioCtx.close().catch(() => {});
    };

    if (signal) {
      signal.addEventListener('abort', () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanup();
        reject(new DOMException('Slideshow cancelled', 'AbortError'));
      });
    }

    recorder.onstop = () => {
      cleanup();
      if (signal?.aborted) return;
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      onProgress?.(100);
      resolve({
        blob,
        url,
        mimeType: blob.type || mimeType,
        duration: totalSec,
      });
    };

    const drawBackground = () => {
      ctx.fillStyle = styleBg[style];
      ctx.fillRect(0, 0, width, height);

      if (style === 'Colorful Memories') {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.14)';
        ctx.beginPath();
        ctx.arc(width * 0.15, height * 0.12, 160, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(96, 165, 250, 0.14)';
        ctx.beginPath();
        ctx.arc(width * 0.85, height * 0.85, 180, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === 'Film / Vintage') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        for (let y = 28; y < height - 28; y += 54) {
          ctx.fillRect(14, y, 14, 22);
          ctx.fillRect(width - 28, y, 14, 22);
        }
      }
    };

    const renderFrame = () => {
      if (signal?.aborted) return;
      const elapsedMs = performance.now() - startTime;
      const elapsedSec = elapsedMs / 1000;
      onProgress?.(Math.min(99, Math.round((elapsedMs / totalMs) * 100)));

      drawBackground();

      if (includeIntroOutro && elapsedSec < introSec) {
        // Intro Card
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(caption?.trim() || "Let's Make Some Memories!", width / 2, height / 2 - 20);
        ctx.fillStyle = '#8B5CF6';
        ctx.font = '700 22px "Manrope", sans-serif';
        ctx.fillText(brandName, width / 2, height / 2 + 28);
      } else if (
        includeIntroOutro &&
        elapsedSec >= introSec + totalPhotosSec
      ) {
        // Outro Card
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(brandName, width / 2, height / 2 - 14);
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.7)' : '#77768A';
        ctx.font = '600 20px "Manrope", sans-serif';
        ctx.fillText('Captured & Shared with Love ✨', width / 2, height / 2 + 28);
      } else {
        // Photo Slide
        const photoTime = Math.max(0, elapsedSec - introSec);
        const idx = Math.min(
          images.length - 1,
          Math.floor(photoTime / durationPerPhoto)
        );
        const localTime = photoTime - idx * durationPerPhoto;
        const transSec = transition === 'none' ? 0 : 0.45;
        const tProgress = transSec > 0 ? Math.min(1, localTime / transSec) : 1;

        ctx.save();
        if (transition === 'fade') {
          ctx.globalAlpha = tProgress;
        } else if (transition === 'slide') {
          const offsetX = (1 - tProgress) * width * 0.35;
          ctx.translate(offsetX, 0);
          ctx.globalAlpha = tProgress;
        }

        // Photo Frame Card
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(pad - 10, pad - 10, frameW + 20, frameH + 20);
        drawCoverImage(ctx, images[idx], pad, pad, frameW, frameH);
        ctx.restore();

        // Bottom Branding
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          caption?.trim() ? `${caption.trim()} · ${brandName}` : brandName,
          width / 2,
          height - 40
        );
      }

      if (elapsedMs < totalMs) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        if (recorder.state !== 'inactive') recorder.stop();
      }
    };

    recorder.start(250);
    rafId = requestAnimationFrame(renderFrame);
  });
}
