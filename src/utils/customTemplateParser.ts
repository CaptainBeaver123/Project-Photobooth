import type { PhotoSlot } from '../types/photobooth';

export interface ParsedCustomTemplate {
  canvasWidth: number;
  canvasHeight: number;
  slots: PhotoSlot[];
  overlayImageUrl: string;
}

/**
 * Checks whether an RGB(A) pixel is chroma-key green or already transparent.
 * sensitivity: 0..100 (default 50)
 */
function isKeyPixel(
  r: number,
  g: number,
  b: number,
  a: number,
  sensitivity: number
): boolean {
  if (a < 30) return true; // Support pre-cutout transparent PNGs too

  // Higher sensitivity -> more permissive green matching
  const minGreen = Math.max(70, 150 - sensitivity * 0.8);
  const ratio = 1.65 - (sensitivity / 100) * 0.45; // 1.65 down to 1.20
  const maxRB = Math.max(r, b);

  return g >= minGreen && g > maxRB * ratio && g - maxRB > 28;
}

function loadFileAsImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Parses an uploaded PNG/JPG template:
 * 1. Detects contiguous green (or transparent) regions as PhotoSlot bounding boxes.
 * 2. Keys out green pixels with soft edge feathering to produce a transparent overlay PNG.
 */
export async function parseCustomTemplateImage(
  file: File,
  sensitivity = 55
): Promise<ParsedCustomTemplate> {
  const img = await loadFileAsImage(file);

  // Cap max dimension at 2000px for crisp quality & fast localStorage/IndexedDB persistence
  const maxDim = 2000;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvasWidth = Math.round(img.width * scale);
  const canvasHeight = Math.round(img.height * scale);

  // 1. Create full-res canvas and key out green pixels
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = canvasWidth;
  fullCanvas.height = canvasHeight;
  const fullCtx = fullCanvas.getContext('2d');
  if (!fullCtx) throw new Error('Could not initialize canvas context');

  fullCtx.drawImage(img, 0, 0, canvasWidth, canvasHeight);
  const fullData = fullCtx.getImageData(0, 0, canvasWidth, canvasHeight);
  const pixels = fullData.data;

  const minGreen = Math.max(70, 150 - sensitivity * 0.8);
  const ratio = 1.65 - (sensitivity / 100) * 0.45;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const a = pixels[i + 3];

    if (a < 30) {
      pixels[i + 3] = 0;
      continue;
    }

    const maxRB = Math.max(r, b);
    if (g >= minGreen && g > maxRB * ratio && g - maxRB > 28) {
      // Pure green-key pixel -> fully transparent
      pixels[i + 3] = 0;
    } else if (g >= minGreen * 0.85 && g > maxRB * (ratio * 0.88) && g - maxRB > 16) {
      // Anti-aliased edge pixel -> feather alpha & despill green
      const strength = Math.min(1, (g - maxRB) / 45);
      pixels[i + 3] = Math.round(a * (1 - strength * 0.85));
      pixels[i + 1] = Math.min(g, maxRB + 10);
    }
  }

  fullCtx.putImageData(fullData, 0, 0);
  const overlayImageUrl = fullCanvas.toDataURL('image/png');

  // 2. Downscale for fast connected-component bounding-box detection
  const analyzeMax = 360;
  const aScale = Math.min(1, analyzeMax / Math.max(canvasWidth, canvasHeight));
  const aw = Math.max(1, Math.round(canvasWidth * aScale));
  const ah = Math.max(1, Math.round(canvasHeight * aScale));

  const analyzeCanvas = document.createElement('canvas');
  analyzeCanvas.width = aw;
  analyzeCanvas.height = ah;
  const aCtx = analyzeCanvas.getContext('2d');
  if (!aCtx) throw new Error('Could not initialize analysis canvas');

  aCtx.drawImage(img, 0, 0, aw, ah);
  const aData = aCtx.getImageData(0, 0, aw, ah).data;

  const mask = new Uint8Array(aw * ah);
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const idx = (y * aw + x) * 4;
      if (isKeyPixel(aData[idx], aData[idx + 1], aData[idx + 2], aData[idx + 3], sensitivity)) {
        mask[y * aw + x] = 1;
      }
    }
  }

  // BFS connected components
  const visited = new Uint8Array(aw * ah);
  const rawBoxes: { minX: number; minY: number; maxX: number; maxY: number; area: number }[] = [];
  const queue = new Int32Array(aw * ah);
  const minArea = aw * ah * 0.015; // Ignore specks smaller than 1.5% of image

  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const start = y * aw + x;
      if (mask[start] === 0 || visited[start] === 1) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;

      while (head < tail) {
        const curr = queue[head++];
        const cx = curr % aw;
        const cy = (curr - cx) / aw;
        area++;

        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        // 4-neighbors
        if (cx > 0) {
          const n = curr - 1;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cx < aw - 1) {
          const n = curr + 1;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy > 0) {
          const n = curr - aw;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
        if (cy < ah - 1) {
          const n = curr + aw;
          if (mask[n] === 1 && visited[n] === 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      if (area >= minArea) {
        rawBoxes.push({ minX, minY, maxX, maxY, area });
      }
    }
  }

  // Convert back to full-res coordinates with slight 2px bleed so no thin gap appears under overlay
  const invX = canvasWidth / aw;
  const invY = canvasHeight / ah;
  const bleed = 3;

  const slots: PhotoSlot[] = rawBoxes
    .map((b) => {
      const x = Math.max(0, Math.floor(b.minX * invX) - bleed);
      const y = Math.max(0, Math.floor(b.minY * invY) - bleed);
      const right = Math.min(canvasWidth, Math.ceil((b.maxX + 1) * invX) + bleed);
      const bottom = Math.min(canvasHeight, Math.ceil((b.maxY + 1) * invY) + bleed);
      return {
        x,
        y,
        width: right - x,
        height: bottom - y,
        borderRadius: 0,
      };
    })
    // Sort top-to-bottom (with 40px row tolerance), then left-to-right
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 40) return a.y - b.y;
      return a.x - b.x;
    });

  return {
    canvasWidth,
    canvasHeight,
    slots,
    overlayImageUrl,
  };
}
