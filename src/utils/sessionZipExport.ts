import JSZip from 'jszip';
import type { CaptureSlotMedia, TemplateConfig } from '../types/photobooth';
import { getVideoExtension } from './videoRecorder';

export interface SessionExportPayload {
  sessionId: string;
  template: TemplateConfig;
  captureProcedure: string;
  selectedOutputType: string;
  slots: CaptureSlotMedia[];
  composedPhotoUrl?: string;
  composedPhotoFormat?: 'image/png' | 'image/jpeg';
  exportedVideo?: {
    blob: Blob;
    url: string;
    mimeType: string;
    sourceTab: 'video' | 'hybrid';
  } | null;
}

export interface SessionInfoMetadata {
  sessionId: string;
  exportedAt: string;
  template: {
    id: string;
    name: string;
    category: string;
    photoCount: number;
  };
  captureProcedure: string;
  selectedOutputType: string;
  totalPhotoSlots: number;
  totalAcceptedPhotos: number;
  generatedFiles: string[];
  exportStatus: 'ready';
}

function padTwo(n: number): string {
  return String(n).padStart(2, '0');
}

function dateTimeStamp(d = new Date()): string {
  const date = `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}`;
  const time = `${padTwo(d.getHours())}-${padTwo(d.getMinutes())}-${padTwo(d.getSeconds())}`;
  return `${date}_${time}`;
}

function getImageExtension(mimeOrUrl: string): 'jpg' | 'png' {
  if (mimeOrUrl.includes('image/png') || mimeOrUrl.startsWith('data:image/png')) {
    return 'png';
  }
  return 'jpg';
}

async function fetchAsBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to read asset (${res.status})`);
  }
  return res.blob();
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Generates and downloads a single ZIP archive containing all available assets
 * for the current session without modifying or deleting any source assets.
 */
export async function downloadSessionAllZip(
  payload: SessionExportPayload,
  onProgress?: (percent: number, stage: string) => void
): Promise<{ filename: string; fileCount: number }> {
  const zip = new JSZip();
  const generatedFiles: string[] = [];

  onProgress?.(5, 'Collecting individual photos...');

  // 1. INDIVIDUAL_PHOTOS/ (never split into RAW/FINAL)
  const photoSlots = payload.slots.filter((s) => Boolean(s.photo));
  if (photoSlots.length > 0) {
    const folder = zip.folder('INDIVIDUAL_PHOTOS');
    for (let i = 0; i < photoSlots.length; i++) {
      const slot = photoSlots[i];
      const photo = slot.photo!;
      const blob = photo.blob ? photo.blob : await fetchAsBlob(photo.url);
      const ext = getImageExtension(photo.mimeType || photo.url);
      const name = `Photo_${padTwo(i + 1)}.${ext}`;
      folder?.file(name, blob);
      generatedFiles.push(`INDIVIDUAL_PHOTOS/${name}`);
    }
  }

  onProgress?.(30, 'Adding template output...');

  // 2. TEMPLATE_OUTPUT/ (only if composed photo exists)
  if (payload.composedPhotoUrl) {
    const tplBlob = await fetchAsBlob(payload.composedPhotoUrl);
    const ext = getImageExtension(payload.composedPhotoFormat || payload.composedPhotoUrl);
    const name = `Photostrip.${ext}`;
    zip.folder('TEMPLATE_OUTPUT')?.file(name, tplBlob);
    generatedFiles.push(`TEMPLATE_OUTPUT/${name}`);
  }

  onProgress?.(50, 'Adding video output...');

  // 3. VIDEO/ (only if video output has been rendered)
  if (payload.exportedVideo?.blob) {
    const ext = getVideoExtension(payload.exportedVideo.mimeType);
    const name = `Photobooth_Video.${ext}`;
    zip.folder('VIDEO')?.file(name, payload.exportedVideo.blob);
    generatedFiles.push(`VIDEO/${name}`);
  }

  if (generatedFiles.length === 0) {
    throw new Error('No assets available to download for this session.');
  }

  // 4. SESSION_INFO.json
  const info: SessionInfoMetadata = {
    sessionId: payload.sessionId,
    exportedAt: new Date().toISOString(),
    template: {
      id: payload.template.id,
      name: payload.template.name,
      category: payload.template.category,
      photoCount: payload.template.photoCount,
    },
    captureProcedure: payload.captureProcedure,
    selectedOutputType: payload.selectedOutputType,
    totalPhotoSlots: payload.template.photoCount,
    totalAcceptedPhotos: photoSlots.length,
    generatedFiles,
    exportStatus: 'ready',
  };
  zip.file('SESSION_INFO.json', JSON.stringify(info, null, 2));

  onProgress?.(60, 'Creating ZIP archive...');

  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => {
      const scaled = 60 + Math.round(meta.percent * 0.38);
      onProgress?.(Math.min(98, scaled), 'Compressing ZIP archive...');
    }
  );

  const safeTimestamp = dateTimeStamp();
  const filename = `Photobooth_Session_${safeTimestamp}.zip`;
  triggerBlobDownload(zipBlob, filename);

  onProgress?.(100, 'Download started');
  return { filename, fileCount: generatedFiles.length + 1 };
}

/**
 * Downloads only the individual captured photos for the current session as a ZIP.
 */
export async function downloadIndividualPhotosZip(
  sessionId: string,
  slots: CaptureSlotMedia[],
  onProgress?: (percent: number) => void
): Promise<number> {
  const photoSlots = slots.filter((s) => Boolean(s.photo));
  if (photoSlots.length === 0) {
    throw new Error('No individual photos available.');
  }

  const zip = new JSZip();
  const folder = zip.folder('INDIVIDUAL_PHOTOS');

  for (let i = 0; i < photoSlots.length; i++) {
    const photo = photoSlots[i].photo!;
    const blob = photo.blob ? photo.blob : await fetchAsBlob(photo.url);
    const ext = getImageExtension(photo.mimeType || photo.url);
    folder?.file(`Photo_${padTwo(i + 1)}.${ext}`, blob);
  }

  zip.file(
    'SESSION_INFO.json',
    JSON.stringify(
      {
        sessionId,
        exportedAt: new Date().toISOString(),
        totalAcceptedPhotos: photoSlots.length,
      },
      null,
      2
    )
  );

  const zipBlob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' },
    (meta) => onProgress?.(Math.round(meta.percent))
  );

  triggerBlobDownload(zipBlob, `Individual_Photos_${dateTimeStamp()}.zip`);
  return photoSlots.length;
}
