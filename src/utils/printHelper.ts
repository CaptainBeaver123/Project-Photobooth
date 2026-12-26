export type PrintSizeId = '4x6' | 'original';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Generates a print-ready PNG dataURL.
 * For '4x6', composes onto a 1200x1800px (or 1800x1200px landscape) 300 DPI sheet
 * preserving the original template aspect ratio with crisp white print margins.
 */
export async function generatePrintReadyImage(
  sourceDataUrl: string,
  size: PrintSizeId
): Promise<string> {
  if (size === 'original') return sourceDataUrl;

  const img = await loadImage(sourceDataUrl);
  const isLandscape = img.width > img.height;
  const targetW = isLandscape ? 1800 : 1200;
  const targetH = isLandscape ? 1200 : 1800;

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);

  const margin = 48;
  const maxW = targetW - margin * 2;
  const maxH = targetH - margin * 2;
  const scale = Math.min(maxW / img.width, maxH / img.height);
  const drawW = Math.round(img.width * scale);
  const drawH = Math.round(img.height * scale);
  const dx = Math.round((targetW - drawW) / 2);
  const dy = Math.round((targetH - drawH) / 2);

  ctx.drawImage(img, dx, dy, drawW, drawH);
  return canvas.toDataURL('image/png');
}

export function triggerBrowserPrint(dataUrl: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`
    <!doctype html>
    <html>
      <head>
        <title>Print — Photobooth by Encang</title>
        <style>
          @page { margin: 0; }
          body { margin: 0; display: flex; align-items: center; justify-content: center; height: 100vh; background: #fff; }
          img { max-width: 100%; max-height: 100vh; object-fit: contain; }
        </style>
      </head>
      <body>
        <img src="${dataUrl}" onload="window.focus(); window.print();" />
      </body>
    </html>
  `);
  doc.close();

  window.setTimeout(() => {
    if (document.body.contains(iframe)) {
      document.body.removeChild(iframe);
    }
  }, 60000);
}
