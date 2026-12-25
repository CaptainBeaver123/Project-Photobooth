export interface RecordedClipResult {
  blob: Blob;
  url: string;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  size: number;
}

export function pickSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function getVideoExtension(mimeType: string): 'mp4' | 'webm' {
  return mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}

/**
 * Records from a live HTMLVideoElement through an offscreen canvas so that
 * mirrored previews are baked cleanly into the recorded video clip.
 */
export class MirrorAwareClipRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private canvasStream: MediaStream | null = null;
  private startTime = 0;
  private mimeType = '';
  private width = 0;
  private height = 0;

  start(videoEl: HTMLVideoElement, mirror: boolean): boolean {
    if (typeof MediaRecorder === 'undefined' || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
      return false;
    }

    const mime = pickSupportedVideoMimeType();
    if (!mime) return false;

    this.mimeType = mime;
    // Cap recording resolution to 1280x720 for smooth real-time encoding & fast composition
    const scale = Math.min(1, 1280 / Math.max(videoEl.videoWidth, videoEl.videoHeight));
    this.width = Math.round(videoEl.videoWidth * scale);
    this.height = Math.round(videoEl.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    this.canvas = canvas;
    this.chunks = [];

    const drawLoop = () => {
      if (!this.canvas || !ctx) return;
      ctx.save();
      if (mirror) {
        ctx.translate(this.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(videoEl, 0, 0, this.width, this.height);
      ctx.restore();
      this.rafId = requestAnimationFrame(drawLoop);
    };
    drawLoop();

    this.canvasStream = canvas.captureStream(30);

    try {
      this.recorder = new MediaRecorder(this.canvasStream, {
        mimeType: mime,
        videoBitsPerSecond: 2_500_000,
      });
    } catch {
      this.recorder = new MediaRecorder(this.canvasStream);
      this.mimeType = this.recorder.mimeType || mime;
    }

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.startTime = performance.now();
    this.recorder.start(200);
    return true;
  }

  stop(): Promise<RecordedClipResult | null> {
    return new Promise((resolve) => {
      const rec = this.recorder;
      if (!rec || rec.state === 'inactive') {
        this.cleanup();
        resolve(null);
        return;
      }

      rec.onstop = () => {
        const duration = Math.max(0.5, (performance.now() - this.startTime) / 1000);
        const blob = new Blob(this.chunks, { type: this.mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const result: RecordedClipResult = {
          blob,
          url,
          mimeType: blob.type || this.mimeType || 'video/webm',
          duration,
          width: this.width,
          height: this.height,
          size: blob.size,
        };
        this.cleanup();
        resolve(blob.size > 0 ? result : null);
      };

      try {
        rec.stop();
      } catch {
        this.cleanup();
        resolve(null);
      }
    });
  }

  cancel(): void {
    try {
      if (this.recorder && this.recorder.state !== 'inactive') {
        this.recorder.onstop = null;
        this.recorder.stop();
      }
    } catch {
      // ignore
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.canvasStream) {
      this.canvasStream.getTracks().forEach((t) => t.stop());
      this.canvasStream = null;
    }
    this.recorder = null;
    this.canvas = null;
    this.chunks = [];
  }
}

/**
 * Repeats a recorded video clip `repeatCount` times (default 3) seamlessly into a
 * single output video file without altering speed, resolution, aspect ratio, or quality.
 */
export async function loopVideoClip(
  clip: RecordedClipResult,
  repeatCount = 3
): Promise<RecordedClipResult> {
  if (
    repeatCount <= 1 ||
    typeof MediaRecorder === 'undefined' ||
    typeof document === 'undefined'
  ) {
    return clip;
  }

  const video = document.createElement('video');
  video.src = clip.url;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Failed to load clip for looping'));
    });

    const width = video.videoWidth || clip.width || 1280;
    const height = video.videoHeight || clip.height || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return clip;

    const mime = clip.mimeType || pickSupportedVideoMimeType() || 'video/webm';
    const stream = canvas.captureStream(30);
    const chunks: BlobPart[] = [];

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 2_500_000,
      });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    let active = true;
    let rafId = 0;
    const draw = () => {
      if (!active) return;
      if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, width, height);
      }
      rafId = requestAnimationFrame(draw);
    };

    recorder.start(200);
    draw();

    for (let i = 0; i < repeatCount; i++) {
      if (i > 0) {
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          };
          video.addEventListener('seeked', onSeeked);
          video.currentTime = 0;
          window.setTimeout(() => {
            video.removeEventListener('seeked', onSeeked);
            resolve();
          }, 500);
        });
      }
      await video.play();
      const maxIterMs = Math.max(3000, Math.round(clip.duration * 1000) + 2500);
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          video.onended = null;
          video.onerror = null;
          resolve();
        }, maxIterMs);
        video.onended = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('Video playback error while looping'));
        };
      });
    }

    active = false;
    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    await stopped;
    stream.getTracks().forEach((t) => t.stop());

    const loopedBlob = new Blob(chunks, {
      type: recorder.mimeType || mime,
    });
    if (loopedBlob.size === 0) return clip;

    const loopedUrl = URL.createObjectURL(loopedBlob);
    if (clip.url.startsWith('blob:')) {
      URL.revokeObjectURL(clip.url);
    }

    return {
      blob: loopedBlob,
      url: loopedUrl,
      mimeType: loopedBlob.type || mime,
      duration: Math.round(clip.duration * repeatCount * 10) / 10,
      width,
      height,
      size: loopedBlob.size,
    };
  } catch {
    return clip;
  } finally {
    video.onended = null;
    video.onerror = null;
    video.src = '';
  }
}

