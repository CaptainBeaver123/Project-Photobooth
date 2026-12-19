import type {
  DslrCameraSettings,
  DslrStatusSnapshot,
} from '../types/photobooth';

export interface DslrCaptureResponse {
  captureId: string;
  status: string;
  fileName?: string;
  fileSize?: number;
  error?: string;
  createdAt: string;
}

export class DslrBridgeClient {
  private baseUrl: string;
  private token: string;
  private ws: WebSocket | null = null;
  private frameListeners = new Set<(blob: Blob) => void>();
  private eventListeners = new Set<(event: string, data: unknown) => void>();

  constructor(baseUrl = 'http://127.0.0.1:5055', token = 'andra-local-bridge-token') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
  }

  configure(baseUrl: string, token: string) {
    const clean = baseUrl.replace(/\/+$/, '');
    if (clean !== this.baseUrl || token !== this.token) {
      this.baseUrl = clean;
      this.token = token;
      this.disconnectWebSocket();
    }
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': this.token,
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      let msg = `Bridge error (${res.status})`;
      try {
        const body = await res.json();
        if (body?.error) msg = body.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.json() as Promise<T>;
  }

  getStatus(): Promise<DslrStatusSnapshot> {
    return this.request<DslrStatusSnapshot>('/api/camera/status');
  }

  connect(): Promise<DslrStatusSnapshot> {
    return this.request<DslrStatusSnapshot>('/api/camera/connect', {
      method: 'POST',
    });
  }

  disconnect(): Promise<DslrStatusSnapshot> {
    return this.request<DslrStatusSnapshot>('/api/camera/disconnect', {
      method: 'POST',
    });
  }

  startLiveView(): Promise<DslrStatusSnapshot> {
    return this.request<DslrStatusSnapshot>('/api/camera/liveview/start', {
      method: 'POST',
    });
  }

  stopLiveView(): Promise<DslrStatusSnapshot> {
    return this.request<DslrStatusSnapshot>('/api/camera/liveview/stop', {
      method: 'POST',
    });
  }

  capturePhoto(): Promise<DslrCaptureResponse> {
    return this.request<DslrCaptureResponse>('/api/camera/capture', {
      method: 'POST',
    });
  }

  async fetchCapturedImageDataUrl(captureId: string): Promise<string> {
    const res = await fetch(
      `${this.baseUrl}/api/camera/capture/${encodeURIComponent(captureId)}/image`,
      {
        headers: { 'X-Bridge-Token': this.token },
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to transfer DSLR image (${res.status})`);
    }
    const blob = await res.blob();
    if (blob.size === 0) {
      throw new Error('Transferred DSLR image file is empty.');
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  getSettings(): Promise<DslrCameraSettings> {
    return this.request<DslrCameraSettings>('/api/camera/settings');
  }

  updateSettings(next: DslrCameraSettings): Promise<DslrCameraSettings> {
    return this.request<DslrCameraSettings>('/api/camera/settings', {
      method: 'POST',
      body: JSON.stringify(next),
    });
  }

  connectWebSocket(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const wsUrl = this.baseUrl.replace(/^http/, 'ws') + `/ws?token=${encodeURIComponent(this.token)}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'blob';

    ws.onmessage = (msg) => {
      if (msg.data instanceof Blob) {
        this.frameListeners.forEach((cb) => cb(msg.data));
      } else if (typeof msg.data === 'string') {
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed?.event) {
            this.eventListeners.forEach((cb) => cb(parsed.event, parsed.data));
          }
        } catch {
          // ignore malformed event
        }
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.eventListeners.forEach((cb) =>
        cb('ws.disconnected', { timestamp: Date.now() })
      );
    };

    this.ws = ws;
  }

  disconnectWebSocket(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  onLiveViewFrame(cb: (blob: Blob) => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  onEvent(cb: (event: string, data: unknown) => void): () => void {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }
}

export const dslrBridge = new DslrBridgeClient();
