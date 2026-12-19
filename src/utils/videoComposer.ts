import type {
  CaptureSlotMedia,
  DecorationPreset,
  TemplateConfig,
} from '../types/photobooth';
import { drawFramedMedia } from './framing';
import {
  drawRoundedRectPath,
  drawTemplateBackgroundAndBorder,
  drawTemplateDecorations,
  drawTemplateFooter,
} from './templateRenderer';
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

      // 1. Background & Border
      drawTemplateBackgroundAndBorder(ctx, template, bg);

      // 2. Slots
      template.slots.forEach((slot, idx) => {
        ctx.save();
        drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
        ctx.clip();

        const media = loadedSlots[idx];
        const slotData = slots[idx];
        if (media?.kind === 'video') {
          drawFramedMedia(
            ctx,
            media.vid,
            media.vid.videoWidth,
            media.vid.videoHeight,
            slot.x,
            slot.y,
            slot.width,
            slot.height,
            slotData?.videoFraming
          );
        } else if (media?.kind === 'photo') {
          drawFramedMedia(
            ctx,
            media.img,
            media.img.width,
            media.img.height,
            slot.x,
            slot.y,
            slot.width,
            slot.height,
            slotData?.photoFraming
          );
        } else {
          ctx.fillStyle = '#E5E7EB';
          ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
        }
        ctx.restore();
      });

      // 3. Custom Overlay
      if (overlayImg) {
        ctx.drawImage(overlayImg, 0, 0, template.canvasWidth, template.canvasHeight);
      }

      // 4. Decorations
      drawTemplateDecorations(
        ctx,
        options.decorationPreset ?? template.decorationPreset,
        template.canvasWidth,
        template.canvasHeight,
        template.accentColor
      );

      // 5. Footer
      drawTemplateFooter(ctx, template, bg, caption, eventName, brandName);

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
