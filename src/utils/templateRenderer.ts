import type {
  DecorationPreset,
  EventBrandingConfig,
  TemplateConfig,
} from '../types/photobooth';

export function drawRoundedRectPath(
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

export function drawTemplateBackgroundAndBorder(
  ctx: CanvasRenderingContext2D,
  template: TemplateConfig,
  bg: string
) {
  const isDarkBg = bg.toLowerCase() === '#25243a';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, template.canvasWidth, template.canvasHeight);

  if (template.borderStyle === 'filmstrip') {
    ctx.fillStyle = isDarkBg ? 'rgba(255,255,255,0.16)' : 'rgba(37,36,58,0.12)';
    const holeW = 20;
    const holeH = 26;
    const step = 62;
    for (let y = 44; y < template.canvasHeight - 140; y += step) {
      drawRoundedRectPath(ctx, 22, y, holeW, holeH, 5);
      ctx.fill();
      drawRoundedRectPath(ctx, template.canvasWidth - 22 - holeW, y, holeW, holeH, 5);
      ctx.fill();
    }
  } else if (template.borderStyle === 'solid' || template.borderStyle === 'polaroid') {
    ctx.strokeStyle = isDarkBg ? 'rgba(255,255,255,0.18)' : 'rgba(37,36,58,0.1)';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, template.canvasWidth - 24, template.canvasHeight - 24);
  }
}

export function drawTemplateDecorations(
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

export function drawTemplateFooter(
  ctx: CanvasRenderingContext2D,
  template: TemplateConfig,
  bg: string,
  caption?: string,
  eventName?: string | null,
  brandName = 'Photobooth by Encang',
  branding?: EventBrandingConfig | null,
  logoImg?: HTMLImageElement | null
) {
  const showBranding = Boolean(branding?.enabled);
  if (template.overlayImageUrl && !caption?.trim() && !showBranding) return;

  const isDarkBg = bg.toLowerCase() === '#25243a';
  const textColor = isDarkBg ? '#FAFAFC' : template.textColor;

  const maxSlotBottom = Math.max(...template.slots.map((s) => s.y + s.height));
  const footerCenterY =
    maxSlotBottom + (template.canvasHeight - maxSlotBottom) / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const primaryTitle =
    caption?.trim() ||
    (showBranding && branding?.eventName) ||
    eventName?.trim() ||
    template.footerLabel;

  ctx.fillStyle = showBranding && branding?.primaryColor && !isDarkBg
    ? branding.primaryColor
    : textColor;
  ctx.font = `800 ${template.canvasWidth > 900 ? 34 : 26}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(primaryTitle, template.canvasWidth / 2, footerCenterY - 14);

  if (!template.overlayImageUrl) {
    const subParts: string[] = [];
    if (showBranding && branding?.organizationName) {
      subParts.push(branding.organizationName);
    } else {
      subParts.push(brandName);
    }
    if (showBranding && branding?.tagline) {
      subParts.push(branding.tagline);
    } else {
      subParts.push(
        (showBranding && branding?.eventDate) ||
          new Date().toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
      );
    }

    ctx.fillStyle = isDarkBg ? 'rgba(250,250,252,0.72)' : '#77768A';
    ctx.font = `600 ${template.canvasWidth > 900 ? 20 : 16}px "Manrope", sans-serif`;
    ctx.fillText(subParts.join(' · '), template.canvasWidth / 2, footerCenterY + 22);
  }

  if (showBranding && logoImg) {
    const maxLogoH = 44;
    const scale = Math.min(1, maxLogoH / logoImg.height);
    const lw = logoImg.width * scale;
    const lh = logoImg.height * scale;
    ctx.drawImage(logoImg, template.canvasWidth - lw - 24, 20, lw, lh);
  }
}
