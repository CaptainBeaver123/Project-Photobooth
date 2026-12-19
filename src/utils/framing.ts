import { DEFAULT_FRAMING, type FramingConfig } from '../types/photobooth';

/**
 * Draws an image or video element into a slot rectangle using the exact same
 * fitMode, scale, offsetX/offsetY (%), and mirror rules as the CSS preview.
 */
export function drawFramedMedia(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  x: number,
  y: number,
  w: number,
  h: number,
  framing: FramingConfig = DEFAULT_FRAMING
) {
  if (srcW === 0 || srcH === 0) return;

  const srcRatio = srcW / srcH;
  const targetRatio = w / h;

  let drawW = w;
  let drawH = h;

  if (framing.fitMode === 'contain') {
    if (srcRatio > targetRatio) {
      drawW = w;
      drawH = w / srcRatio;
    } else {
      drawH = h;
      drawW = h * srcRatio;
    }
  } else {
    // 'cover'
    if (srcRatio > targetRatio) {
      drawH = h;
      drawW = h * srcRatio;
    } else {
      drawW = w;
      drawH = w / srcRatio;
    }
  }

  ctx.save();
  const cx = x + w / 2 + (framing.offsetX / 100) * w;
  const cy = y + h / 2 + (framing.offsetY / 100) * h;

  ctx.translate(cx, cy);
  if (framing.rotation) {
    ctx.rotate((framing.rotation * Math.PI) / 180);
  }
  ctx.scale(
    (framing.mirror ? -1 : 1) * framing.scale,
    framing.scale
  );

  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

/**
 * Returns CSS style for <img> or <video> inside a relative overflow-hidden slot
 * so that live preview and result preview match drawFramedMedia 1:1.
 */
export function getFramedMediaStyle(
  framing: FramingConfig = DEFAULT_FRAMING
): React.CSSProperties {
  return {
    objectFit: framing.fitMode,
    transform: `translate(${framing.offsetX}%, ${framing.offsetY}%) scale(${
      framing.mirror ? -framing.scale : framing.scale
    }, ${framing.scale}) rotate(${framing.rotation}deg)`,
    transformOrigin: 'center center',
  };
}
