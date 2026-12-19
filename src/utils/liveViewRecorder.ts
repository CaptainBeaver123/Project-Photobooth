import { pickSupportedVideoMimeType } from './videoRecorder';

export interface LiveViewRecordedClip {
  blob: Blob;
  url: string;
  mimeType: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  frameCount: number;
  hadInterruption: boolean;
}

/**
 * Records incoming DSLR Live View frames rendered on a Canvas via MediaRecorder.
 * Does NOT insert fake static frames during shutter interruption—preserves real frames only.
 */
export class LiveViewStreamRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private stream: MediaStream | null = null;
  private startTime = 0;
  private frameCount = 0;
  private hadInterruption = false;
  private mimeType = '';
  private width = 0;
  private height = 0;

  start(canvas: HTMLCanvasElement): boolean {
    if (typeof MediaRecorder === 'undefined' || canvas.width === 0 || canvas.height === 0) {
      return false;
    }

    const mime = pickSupportedVideoMimeType();
    if (!mime) return false;

    this.mimeType = mime;
    this.width = canvas.width;
    this.height = canvas.height;
    this.chunks = [];
    this.frameCount = 0;
    this.hadInterruption = false;

    this.stream = canvas.captureStream(24);
    try {
      this.recorder = new MediaRecorder(this.stream, {
        mimeType: mime,
        videoBitsPerSecond: 2_500_000,
      });
    } catch {
      this.recorder = new MediaRecorder(this.stream);
      this.mimeType = this.recorder.mimeType || mime;
    }

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.startTime = performance.now();
    this.recorder.start(200);
    return true;
  }

  noteFrameReceived(): void {
    this.frameCount++;
  }

  noteInterruption(): void {
    this.hadInterruption = true;
  }

  stop(): Promise<LiveViewRecordedClip | null> {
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
        const valid = blob.size > 0 && this.frameCount > 0;
        const url = valid ? URL.createObjectURL(blob) : '';
        const res: LiveViewRecordedClip | null = valid
          ? {
              blob,
              url,
              mimeType: blob.type || this.mimeType || 'video/webm',
              duration,
              width: this.width,
              height: this.height,
              size: blob.size,
              frameCount: this.frameCount,
              hadInterruption: this.hadInterruption,
            }
          : null;
        this.cleanup();
        resolve(res);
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
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.recorder = null;
    this.chunks = [];
  }
}
