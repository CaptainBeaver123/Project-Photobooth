import {
  drawVideoEffectOverlay,
  getVideoEffectFilter,
} from '../config/effects';
import type {
  CaptureSlotMedia,
  DecorationPreset,
  EventBrandingConfig,
  TemplateConfig,
  VideoEffectId,
  VideoResolutionPreset,
} from '../types/photobooth';
import { drawFramedMedia } from './framing';
import {
  drawRoundedRectPath,
  drawTemplateBackgroundAndBorder,
  drawTemplateDecorations,
  drawTemplateFooter,
} from './templateRenderer';
import { pickSupportedVideoMimeType } from './videoRecorder';

export type VideoMusicPreset = 'none' | 'ambient' | 'upbeat' | 'custom';

export interface ComposeVideoOptions {
  template: TemplateConfig;
  slots: CaptureSlotMedia[];
  backgroundColor?: string | null;
  decorationPreset?: DecorationPreset | null;
  caption?: string;
  eventName?: string | null;
  brandName?: string;
  branding?: EventBrandingConfig | null;
  effectId?: VideoEffectId;
  resolution?: VideoResolutionPreset;
  musicPreset?: VideoMusicPreset;
  customMusicUrl?: string;
  musicVolume?: number; // 0 to 100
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
    if (src.startsWith('http://') || src.startsWith('https://')) {
      vid.crossOrigin = 'anonymous';
    }
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.onloadeddata = () => resolve(vid);
    vid.onerror = () => reject(new Error('Failed to load captured video clip.'));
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
    brandName = 'Photobooth by Encang',
    branding,
    effectId = 'none',
    resolution = '1080p',
    musicPreset = 'none',
    customMusicUrl,
    musicVolume = 60,
    onProgress,
    signal,
  } = options;

  const mimeType = pickSupportedVideoMimeType();

  const maxDim =
    resolution === '720p' ? 720 : resolution === '1080p' ? 1080 : 1440;
  const scale = Math.min(1, maxDim / Math.max(template.canvasWidth, template.canvasHeight));
  // Ensure even dimensions for video encoders
  const cw = Math.max(2, Math.round((template.canvasWidth * scale) / 2) * 2);
  const ch = Math.max(2, Math.round((template.canvasHeight * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize canvas context');

  const bg = backgroundColor || template.backgroundColor;

  const [overlayImg, logoImg] = await Promise.all([
    template.overlayImageUrl ? loadImage(template.overlayImageUrl).catch(() => null) : Promise.resolve(null),
    branding?.enabled && branding.logoDataUrl
      ? loadImage(branding.logoDataUrl).catch(() => null)
      : Promise.resolve(null),
  ]);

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
        try {
          const vid = await loadVideoElement(slot.video.url);
          return { kind: 'video', vid };
        } catch {
          if (slot.photo) {
            const img = await loadImage(slot.photo.url);
            return { kind: 'photo', img };
          }
          return null;
        }
      }
      if (slot.photo) {
        const img = await loadImage(slot.photo.url);
        return { kind: 'photo', img };
      }
      if (slot.video) {
        try {
          const vid = await loadVideoElement(slot.video.url);
          return { kind: 'video', vid };
        } catch {
          return null;
        }
      }
      return null;
    })
  );

  const videoDurations = slots
    .filter((s) => s.selectedType === 'video' && s.video?.duration)
    .map((s) => s.video!.duration!);
  const targetDurationSec =
    options.durationSeconds ||
    Math.min(
      10,
      Math.max(3, Math.round(Math.max(5, ...(videoDurations.length ? videoDurations : [5]))))
    );

  await Promise.all(
    loadedSlots.map(async (item) => {
      if (item?.kind === 'video') {
        item.vid.currentTime = 0;
        try {
          await item.vid.play();
        } catch {
          // ignore
        }
      }
    })
  );

  const stream = canvas.captureStream(30);

  // Optional Background Music Mixing
  let audioCtx: AudioContext | null = null;
  let audioEl: HTMLAudioElement | null = null;
  let musicInterval: number | null = null;

  if (musicPreset !== 'none' && musicVolume > 0) {
    try {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const masterGain = audioCtx.createGain();
      masterGain.gain.value = (musicVolume / 100) * 0.4;
      masterGain.connect(dest);

      if (musicPreset === 'custom' && customMusicUrl) {
        audioEl = new Audio(customMusicUrl);
        audioEl.crossOrigin = 'anonymous';
        audioEl.loop = true;
        const src = audioCtx.createMediaElementSource(audioEl);
        src.connect(masterGain);
        await audioEl.play();
      } else {
        // Synthesized royalty-free chord loop for ambient / upbeat
        const notes =
          musicPreset === 'upbeat'
            ? [261.63, 329.63, 392.0, 523.25]
            : [220.0, 277.18, 329.63, 440.0];
        let step = 0;
        const playNote = () => {
          if (!audioCtx) return;
          const osc = audioCtx.createOscillator();
          const noteGain = audioCtx.createGain();
          osc.type = musicPreset === 'upbeat' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(
            notes[step % notes.length],
            audioCtx.currentTime
          );
          noteGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
          noteGain.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.08);
          noteGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.55);
          osc.connect(noteGain);
          noteGain.connect(masterGain);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.58);
          step++;
        };
        playNote();
        musicInterval = window.setInterval(
          playNote,
          musicPreset === 'upbeat' ? 360 : 600
        );
      }

      const audioTrack = dest.stream.getAudioTracks()[0];
      if (audioTrack) stream.addTrack(audioTrack);
    } catch {
      // Fallback silently without audio if blocked
    }
  }

  const videoBitsPerSecond = resolution === '720p' ? 2_200_000 : 3_800_000;
  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond })
      : new MediaRecorder(stream, { videoBitsPerSecond });
  } catch {
    recorder = new MediaRecorder(stream);
  }
  const actualMimeType = recorder.mimeType || mimeType || 'video/webm';

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const cssFilter = getVideoEffectFilter(effectId);

  return new Promise<ComposedVideoResult>((resolve, reject) => {
    let rafId = 0;
    const totalMs = targetDurationSec * 1000;
    const startTime = performance.now();

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      if (musicInterval !== null) clearInterval(musicInterval);
      if (audioEl) {
        audioEl.pause();
        audioEl.src = '';
      }
      if (audioCtx) audioCtx.close().catch(() => {});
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
      const blob = new Blob(chunks, { type: actualMimeType });
      const url = URL.createObjectURL(blob);
      onProgress?.(100);
      resolve({
        blob,
        url,
        mimeType: blob.type || actualMimeType,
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

      // 2. Slots (with Video Effect Filter applied to media)
      template.slots.forEach((slot, idx) => {
        ctx.save();
        drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
        ctx.clip();

        ctx.filter = cssFilter;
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
        ctx.filter = 'none';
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

      // 5. Effect Overlay (Grain / Camcorder REC / Soft Glow)
      drawVideoEffectOverlay(
        ctx,
        effectId,
        template.canvasWidth,
        template.canvasHeight,
        elapsed
      );

      // 6. Footer & Event Branding
      drawTemplateFooter(
        ctx,
        template,
        bg,
        caption,
        eventName,
        brandName,
        branding,
        logoImg
      );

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
