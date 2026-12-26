import type {
  CapturedPhoto,
  DecorationPreset,
  EventBrandingConfig,
  FramingConfig,
  PhotoResolutionPreset,
  TemplateConfig,
} from '../types/photobooth';
import { drawFramedMedia } from './framing';
import {
  drawRoundedRectPath,
  drawTemplateBackgroundAndBorder,
  drawTemplateDecorations,
  drawTemplateFooter,
} from './templateRenderer';

export interface ComposeOptions {
  template: TemplateConfig;
  photos: CapturedPhoto[];
  slotFramings?: (FramingConfig | undefined)[];
  format?: 'image/png' | 'image/jpeg';
  resolution?: PhotoResolutionPreset;
  backgroundColor?: string | null;
  decorationPreset?: DecorationPreset | null;
  caption?: string;
  eventName?: string | null;
  brandName?: string;
  branding?: EventBrandingConfig | null;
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

export async function composePhotoboothImage(
  options: ComposeOptions
): Promise<string> {
  const {
    template,
    photos,
    format = 'image/png',
    resolution = 'original',
    backgroundColor,
    decorationPreset,
    caption,
    eventName,
    brandName = 'Photobooth by Encang',
    branding,
  } = options;

  const resScale =
    resolution === 'standard' ? 0.7 : resolution === 'high' ? 1.25 : 1;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(template.canvasWidth * resScale);
  canvas.height = Math.round(template.canvasHeight * resScale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.scale(resScale, resScale);

  const bg = backgroundColor || template.backgroundColor;
  const isDarkBg = bg.toLowerCase() === '#25243a';

  // 1. Background & Border
  drawTemplateBackgroundAndBorder(ctx, template, bg);

  // 2. Load and draw each photo slot
  const loadedImages = await Promise.all(
    photos.slice(0, template.slots.length).map((p) => loadImage(p.dataUrl))
  );

  template.slots.forEach((slot, idx) => {
    ctx.save();
    drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
    ctx.clip();

    const img = loadedImages[idx];
    if (img) {
      drawFramedMedia(
        ctx,
        img,
        img.width,
        img.height,
        slot.x,
        slot.y,
        slot.width,
        slot.height,
        options.slotFramings?.[idx]
      );
    } else {
      ctx.fillStyle = '#E5E7EB';
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
    }
    ctx.restore();

    if (!template.overlayImageUrl) {
      ctx.save();
      drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
      ctx.strokeStyle = isDarkBg ? 'rgba(255,255,255,0.18)' : 'rgba(37,36,58,0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  });

  // 3. Custom PNG/JPG Overlay Frame
  if (template.overlayImageUrl) {
    const overlayImg = await loadImage(template.overlayImageUrl);
    ctx.drawImage(overlayImg, 0, 0, template.canvasWidth, template.canvasHeight);
  }

  // 4. Decorations
  drawTemplateDecorations(
    ctx,
    decorationPreset ?? template.decorationPreset,
    template.canvasWidth,
    template.canvasHeight,
    template.accentColor
  );

  // 5. Footer Branding & Caption
  const logoImg =
    branding?.enabled && branding.logoDataUrl
      ? await loadImage(branding.logoDataUrl).catch(() => null)
      : null;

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

  return canvas.toDataURL(format, format === 'image/jpeg' ? 0.92 : undefined);
}
