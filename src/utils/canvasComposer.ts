import type {
  CapturedPhoto,
  DecorationPreset,
  TemplateConfig,
} from '../types/photobooth';

export interface ComposeOptions {
  template: TemplateConfig;
  photos: CapturedPhoto[];
  format?: 'image/png' | 'image/jpeg';
  backgroundColor?: string | null;
  decorationPreset?: DecorationPreset | null;
  caption?: string;
  eventName?: string | null;
  brandName?: string;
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

function drawDecorations(
  ctx: CanvasRenderingContext2D,
  preset: DecorationPreset,
  width: number,
  height: number,
  accentColor: string
) {
  if (preset === 'none') return;

  ctx.save();
  const points = [
    { x: 32, y: 36, size: 18 },
    { x: width - 34, y: 42, size: 20 },
    { x: 36, y: height - 110, size: 16 },
    { x: width - 36, y: height - 96, size: 18 },
  ];

  if (preset === 'sparkles' || preset === 'stars') {
    ctx.fillStyle = accentColor;
    for (const pt of points) {
      ctx.beginPath();
      const s = pt.size / 2;
      ctx.moveTo(pt.x, pt.y - s);
      ctx.lineTo(pt.x + s * 0.3, pt.y - s * 0.3);
      ctx.lineTo(pt.x + s, pt.y);
      ctx.lineTo(pt.x + s * 0.3, pt.y + s * 0.3);
      ctx.lineTo(pt.x, pt.y + s);
      ctx.lineTo(pt.x - s * 0.3, pt.y + s * 0.3);
      ctx.lineTo(pt.x - s, pt.y);
      ctx.lineTo(pt.x - s * 0.3, pt.y - s * 0.3);
      ctx.closePath();
      ctx.fill();
    }
  } else if (preset === 'hearts') {
    ctx.fillStyle = '#FB7185';
    for (const pt of points) {
      const s = pt.size * 0.55;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y + s * 0.4);
      ctx.bezierCurveTo(pt.x - s, pt.y - s * 0.4, pt.x - s * 0.5, pt.y - s * 1.1, pt.x, pt.y - s * 0.35);
      ctx.bezierCurveTo(pt.x + s * 0.5, pt.y - s * 1.1, pt.x + s, pt.y - s * 0.4, pt.x, pt.y + s * 0.4);
      ctx.fill();
    }
  } else if (preset === 'confetti') {
    const palette = ['#FB7185', '#A78BFA', '#60A5FA', '#FBBF24', '#34D399'];
    const dots = [
      { x: 28, y: 32 },
      { x: width - 32, y: 34 },
      { x: 42, y: height - 42 },
      { x: width - 42, y: height - 42 },
      { x: width / 2 - 140, y: 34 },
      { x: width / 2 + 140, y: 34 },
    ];
    dots.forEach((d, idx) => {
      ctx.fillStyle = palette[idx % palette.length];
      ctx.beginPath();
      ctx.arc(d.x, d.y, 7, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.restore();
}

export async function composePhotoboothImage(
  options: ComposeOptions
): Promise<string> {
  const {
    template,
    photos,
    format = 'image/png',
    backgroundColor,
    decorationPreset,
    caption,
    eventName,
    brandName = 'Photobooth by Andra',
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = template.canvasWidth;
  canvas.height = template.canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  const bg = backgroundColor || template.backgroundColor;
  const isDarkBg = bg.toLowerCase() === '#25243a';
  const textColor = isDarkBg ? '#FAFAFC' : template.textColor;

  // 1. Fill Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 2. Border / Filmstrip sprockets
  if (template.borderStyle === 'filmstrip') {
    ctx.fillStyle = isDarkBg ? 'rgba(255,255,255,0.16)' : 'rgba(37,36,58,0.12)';
    const holeW = 20;
    const holeH = 26;
    const step = 62;
    for (let y = 44; y < canvas.height - 140; y += step) {
      drawRoundedRectPath(ctx, 22, y, holeW, holeH, 5);
      ctx.fill();
      drawRoundedRectPath(ctx, canvas.width - 22 - holeW, y, holeW, holeH, 5);
      ctx.fill();
    }
  } else if (template.borderStyle === 'solid' || template.borderStyle === 'polaroid') {
    ctx.strokeStyle = isDarkBg ? 'rgba(255,255,255,0.18)' : 'rgba(37,36,58,0.1)';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  }

  // 3. Load and draw each photo slot
  const loadedImages = await Promise.all(
    photos.slice(0, template.slots.length).map((p) => loadImage(p.dataUrl))
  );

  template.slots.forEach((slot, idx) => {
    ctx.save();
    drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
    ctx.clip();

    const img = loadedImages[idx];
    if (img) {
      drawCoverImage(ctx, img, slot.x, slot.y, slot.width, slot.height);
    } else {
      ctx.fillStyle = '#E5E7EB';
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
    }
    ctx.restore();

    // Subtle frame outline (skip for custom overlay frames)
    if (!template.overlayImageUrl) {
      ctx.save();
      drawRoundedRectPath(ctx, slot.x, slot.y, slot.width, slot.height, slot.borderRadius);
      ctx.strokeStyle = isDarkBg ? 'rgba(255,255,255,0.18)' : 'rgba(37,36,58,0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  });

  // 4. Custom PNG/JPG Overlay Frame (drawn ON TOP of photos so stickers/elements overlap cleanly)
  if (template.overlayImageUrl) {
    const overlayImg = await loadImage(template.overlayImageUrl);
    ctx.drawImage(overlayImg, 0, 0, canvas.width, canvas.height);
  }

  // 5. Decorations
  drawDecorations(
    ctx,
    decorationPreset ?? template.decorationPreset,
    canvas.width,
    canvas.height,
    template.accentColor
  );

  // 6. Footer Branding & Caption (for custom overlays, only draw if user explicitly adds a caption)
  if (!template.overlayImageUrl || caption?.trim()) {
    const maxSlotBottom = Math.max(...template.slots.map((s) => s.y + s.height));
    const footerCenterY = maxSlotBottom + (canvas.height - maxSlotBottom) / 2;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const primaryTitle = caption?.trim() || eventName?.trim() || template.footerLabel;
    ctx.fillStyle = textColor;
    ctx.font = `800 ${canvas.width > 900 ? 34 : 26}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(primaryTitle, canvas.width / 2, footerCenterY - 14);

    if (!template.overlayImageUrl) {
      ctx.fillStyle = isDarkBg ? 'rgba(250,250,252,0.72)' : '#77768A';
      ctx.font = `600 ${canvas.width > 900 ? 20 : 16}px "Manrope", sans-serif`;
      const dateStr = new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      ctx.fillText(`${brandName} · ${dateStr}`, canvas.width / 2, footerCenterY + 22);
    }
  }

  return canvas.toDataURL(format, format === 'image/jpeg' ? 0.92 : undefined);
}
