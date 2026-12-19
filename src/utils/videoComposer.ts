import type {
  CaptureSlotMedia,
  DecorationPreset,
  TemplateConfig,
} from '../types/photobooth';
import { pickSupportedVideoMimeType } from './videoRecorder';

export interface ComposeVideoOptions {
  template: TemplateConfig;
  slots: CaptureSlotMedia[];
  backgroundColor?: string | null;
  decorationPreset?: DecorationPreset | null;
  caption?: string;
  eventName?: string | null;
  brandName?: string;
  durationSeconds?: number;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface ComposedVideoResult {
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

function loadVideoElement(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.onloadeddata = () => resolve(vid);
    vid.onerror = (err) => reject(err);
    vid.src = src;
    vid.load();
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverMedia(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (srcW === 0 || srcH === 0) return;
  const srcRatio = srcW / srcH;
  const targetRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > targetRatio) {
    sw = srcH * targetRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / targetRatio;
    sy = (srcH - sh) / 2;
  }

  ctx.drawImage(source, sx, sy, sw, sh, x, y, w, h);
}

export async function composeHybridVideo(
  options: ComposeVideoOptions
): Promise<ComposedVideoResult> {
  const {
    template,
    slots,
    backgroundColor,
    caption,
    eventName,
    brandName = 'Photobooth by Andra',
    onProgress,
    signal,
  } = options;

  const mimeType = pickSupportedVideoMimeType();
  if (!mimeType) {
    throw new Error('Video recording is not supported in this browser.');
  }

  // Scale canvas to max 1080px on longest side for reliable 30fps real-time encoding
  const maxDim = 1080;
  const scale = Math.min(1, maxDim / Math.max(template.canvasWidth, template.canvasHeight));
  const cw = Math.round(template.canvasWidth * scale);
  const ch = Math.round(template.canvasHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  const bg = backgroundColor || template.backgroundColor;
  const isDarkBg = bg.toLowerCase() === '#25243a';
  const textColor = isDarkBg ? '#FAFAFC' : template.textColor;

  // Load overlay & slot media
  const overlayImg = template.overlayImageUrl
    ? await loadImage(template.overlayImageUrl)
    : null;

  type LoadedSlot =
    | { kind: 'photo'; img: HTMLImageElement }
    | { kind: 'video'; vid: HTMLVideoElement }
    | null;

  const loadedSlots: LoadedSlot[] = await Promise.all(
    template.slots.map(async (_, idx) => {
      const slot = slots[idx];
      if (!slot) return null;
      const useVideo = slot.selectedType === 'video' && Boolean(slot.video);
      if (useVideo && slot.video) {
        const vid = await loadVideoElement(slot.video.url);
        return { kind: 'video', vid };
      }
      if (slot.photo) {
        const img = await loadImage(slot.photo.url);
        return { kind: 'photo', img };
      }
      if (slot.video) {
        const vid = await loadVideoElement(slot.video.url);
        return { kind: 'video', vid };
      }
      return null;
    })
  );

  // Determine target duration from longest selected video clip (default 5s)
  const videoDurations = slots
    .filter((s) => s.selectedType === 'video' && s.video?.duration)
    .map((s) => s.video!.duration!);
  const targetDurationSec =
    options.durationSeconds ||
    Math.min(10, Math.max(3, Math.round(Math.max(5, ...(videoDurations.length ? videoDurations : [5])))));

  // Start playing all video elements synchronized
  await Promise.all(
    loadedSlots.map(async (item) => {
      if (item?.kind === 'video') {
        item.vid.currentTime = 0;
        try {
          await item.vid.play();
        } catch {
          // ignore autoplay promise rejection in muted offscreen element
        }
      }
    })
  );

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 3_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  return new Promise<ComposedVideoResult>((resolve, reject) => {
    let rafId = 0;
    const totalMs = targetDurationSec * 1000;
    const startTime = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      stream.getTracks().forEach((t) => t.stop());
      loadedSlots.forEach((item) => {
        if (item?.kind === 'video') {
          item.vid.pause();
          item.vid.removeAttribute('src');
          item.vid.load();
        }
      });
    };

    if (signal) {
      signal.addEventListener('abort', () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanup();
        reject(new DOMException('Export cancelled', 'AbortError'));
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
        duration: targetDurationSec,
      });
    };

    const renderFrame = () => {
      if (signal?.aborted) return;
      const elapsed = performance.now() - startTime;
      const progress = Math.min(99, Math.round((elapsed / totalMs) * 100));
      onProgress?.(progress);

      ctx.save();
      ctx.scale(scale, scale);

      // 1. Background
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, template.canvasWidth, template.canvasHeight);

      // 2. Border / Filmstrip
      if (template.borderStyle === 'filmstrip') {
        ctx.fillStyle = isDarkBg ? 'rgba(255,255,255,0.16)' : 'rgba(37,36,58,0.12)';
        for (let y = 44; y < template.canvasHeight - 140; y += 62) {
          drawRoundedRectPath(ctx, 22, y, 20, 26, 5);
          ctx.fill();
          drawRoundedRectPath(ctx, template.canvasWidth - 42, y, 20, 26, 5);
          ctx.fill();
        }
      } else if (template.borderStyle === 'solid' || template.borderStyle === 'polaroid') {
        ctx.strokeStyle = isDarkBg ? 'rgba(255,255,255,0.18)' : 'rgba(37,36,58,0.1)';
        ctx.lineWidth = 6;
        ctx.strokeRect(12, 12, template.canvasWidth - 24, template.canvasHeight - 24);
      }

      // 3. Slots
      template.slots.forEach((slot, idx) => {
        ctx.save();
        drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
        ctx.clip();

        const media = loadedSlots[idx];
        if (media?.kind === 'video') {
          drawCoverMedia(
            ctx,
            media.vid,
            media.vid.videoWidth,
            media.vid.videoHeight,
            slot.x,
            slot.y,
            slot.width,
            slot.height
          );
        } else if (media?.kind === 'photo') {
          drawCoverMedia(
            ctx,
            media.img,
            media.img.width,
            media.img.height,
            slot.x,
            slot.y,
            slot.width,
            slot.height
          );
        } else {
          ctx.fillStyle = '#E5E7EB';
          ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
        }
        ctx.restore();
      });

      // 4. Custom Overlay
      if (overlayImg) {
        ctx.drawImage(overlayImg, 0, 0, template.canvasWidth, template.canvasHeight);
      }

      // 5. Footer
      if (!template.overlayImageUrl || caption?.trim()) {
        const maxSlotBottom = Math.max(...template.slots.map((s) => s.y + s.height));
        const footerCenterY =
          maxSlotBottom + (template.canvasHeight - maxSlotBottom) / 2;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const primaryTitle = caption?.trim() || eventName?.trim() || template.footerLabel;
        ctx.fillStyle = textColor;
        ctx.font = `800 ${template.canvasWidth > 900 ? 34 : 26}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(primaryTitle, template.canvasWidth / 2, footerCenterY - 14);

        if (!template.overlayImageUrl) {
          ctx.fillStyle = isDarkBg ? 'rgba(250,250,252,0.72)' : '#77768A';
          ctx.font = `600 ${template.canvasWidth > 900 ? 20 : 16}px "Manrope", sans-serif`;
          ctx.fillText(
            `${brandName} · ${new Date().toLocaleDateString()}`,
            template.canvasWidth / 2,
            footerCenterY + 22
          );
        }
      }

      ctx.restore();

      if (elapsed < totalMs) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }
    };

    recorder.start(250);
    rafId = requestAnimationFrame(renderFrame);
  });
}
