import type { VideoEffectId } from '../types/photobooth';

export interface VideoEffectPreset {
  id: VideoEffectId;
  label: string;
  cssFilter: string;
}

export const VIDEO_EFFECTS: VideoEffectPreset[] = [
  { id: 'none', label: 'Original', cssFilter: 'none' },
  {
    id: 'vintage',
    label: 'Vintage Film',
    cssFilter: 'sepia(0.45) contrast(1.08) brightness(0.96) saturate(0.85)',
  },
  {
    id: 'camcorder',
    label: 'Retro Camcorder',
    cssFilter: 'contrast(1.14) saturate(1.18) hue-rotate(-6deg)',
  },
  {
    id: 'bw',
    label: 'Black & White',
    cssFilter: 'grayscale(1) contrast(1.15)',
  },
  {
    id: 'warm',
    label: 'Warm Tone',
    cssFilter: 'sepia(0.22) saturate(1.22) brightness(1.03)',
  },
  {
    id: 'cool',
    label: 'Cool Tone',
    cssFilter: 'hue-rotate(14deg) saturate(0.92) brightness(1.02)',
  },
  {
    id: 'grain',
    label: 'Film Grain',
    cssFilter: 'contrast(1.06) saturate(0.95)',
  },
  {
    id: 'glow',
    label: 'Soft Glow',
    cssFilter: 'brightness(1.08) contrast(0.95) saturate(1.1)',
  },
];

export function getVideoEffectFilter(id: VideoEffectId): string {
  return VIDEO_EFFECTS.find((e) => e.id === id)?.cssFilter || 'none';
}

export function drawVideoEffectOverlay(
  ctx: CanvasRenderingContext2D,
  effectId: VideoEffectId,
  width: number,
  height: number,
  elapsedMs: number
) {
  if (effectId === 'none') return;

  ctx.save();
  if (effectId === 'grain' || effectId === 'vintage') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let i = 0; i < 65; i++) {
      const gx = ((i * 73 + Math.floor(elapsedMs / 40) * 31) % width);
      const gy = ((i * 137 + Math.floor(elapsedMs / 50) * 19) % height);
      ctx.fillRect(gx, gy, 2, 2);
    }
  } else if (effectId === 'camcorder') {
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(36, 36, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 18px monospace';
    ctx.textBaseline = 'middle';
    const secs = Math.floor(elapsedMs / 1000)
      .toString()
      .padStart(2, '0');
    ctx.fillText(`REC 00:${secs}`, 52, 37);
  } else if (effectId === 'glow') {
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      width * 0.2,
      width / 2,
      height / 2,
      width * 0.75
    );
    grad.addColorStop(0, 'rgba(255, 245, 250, 0.08)');
    grad.addColorStop(1, 'rgba(251, 113, 133, 0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}
