export type TemplateCategory =
  | '4-Slot Hybrid'
  | 'Classic Photo Strip'
  | 'Minimal & Modern'
  | 'Colorful & Playful'
  | 'Creative & Playful'
  | 'Retro'
  | 'Premium / Editorial'
  | 'Wedding'
  | 'Birthday Party'
  | 'Corporate Event'
  | 'Campus Event';

export type BorderStyle = 'none' | 'filmstrip' | 'solid' | 'polaroid';

export type DecorationPreset = 'none' | 'sparkles' | 'hearts' | 'confetti' | 'stars';

export type CaptureMode = 'photo' | 'video' | 'hybrid';

export interface PhotoSlot {
  x: number;
  y: number;
  width: number;
  height: number;
  borderRadius: number;
}

export interface TemplateConfig {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  photoCount: number;
  aspectRatioLabel: string;
  canvasWidth: number;
  canvasHeight: number;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  borderStyle: BorderStyle;
  decorationPreset: DecorationPreset;
  slots: PhotoSlot[];
  footerLabel: string;
  supportsCaption: boolean;
  isActive: boolean;
  overlayImageUrl?: string;
  isCustom?: boolean;
}

export interface CapturedPhoto {
  id: string;
  dataUrl: string;
  capturedAt: string;
}

export interface MediaAsset {
  id: string;
  kind: 'photo' | 'video';
  url: string;
  blob?: Blob;
  mimeType: string;
  width?: number;
  height?: number;
  duration?: number;
  size?: number;
  capturedAt: string;
}

export interface FramingConfig {
  fitMode: 'cover' | 'contain';
  scale: number;
  offsetX: number; // -50 to 50 (% of slot width)
  offsetY: number; // -50 to 50 (% of slot height)
  rotation: number;
  mirror: boolean;
}

export const DEFAULT_FRAMING: FramingConfig = {
  fitMode: 'cover',
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  mirror: false,
};

export interface CaptureSlotMedia {
  slotIndex: number;
  id: string;
  photo?: MediaAsset;
  video?: MediaAsset;
  photoFraming?: FramingConfig;
  videoFraming?: FramingConfig;
  selectedType: 'photo' | 'video';
  capturedAt: string;
}

export interface BoothEvent {
  id: string;
  name: string;
  description: string;
  eventDate: string;
  location: string;
  brandSubtitle: string;
  primaryColor: string;
  allowedTemplateIds: string[];
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface PhotoSessionRecord {
  id: string;
  eventId: string | null;
  eventName: string | null;
  templateId: string;
  templateName: string;
  sharingToken: string;
  imageDataUrl: string; // Stores image data URL or video Blob/URL in IndexedDB/Supabase
  mediaType?: 'image' | 'video';
  fileType: string;
  caption?: string;
  expiresAt?: string | null;
  createdAt: string;
}

export type SoundPreset = 'classic' | 'chime' | 'pop';

export type VideoEffectId =
  | 'none'
  | 'vintage'
  | 'camcorder'
  | 'bw'
  | 'warm'
  | 'cool'
  | 'grain'
  | 'glow';

export type PhotoResolutionPreset = 'standard' | 'high' | 'original';
export type VideoResolutionPreset = '720p' | '1080p' | 'original';

export interface EventBrandingConfig {
  enabled: boolean;
  eventName: string;
  eventSubtitle: string;
  organizationName: string;
  eventDate: string;
  tagline: string;
  primaryColor: string;
  logoDataUrl?: string;
  applyToPhoto: boolean;
  applyToVideo: boolean;
  applyToHybrid: boolean;
  applyToSlideshow: boolean;
  applyToWelcome: boolean;
}

export interface SessionHistoryRecord {
  sessionId: string;
  createdAt: string;
  templateId: string;
  templateName: string;
  captureProcedure: 'auto' | 'manual';
  completedSlots: number;
  generatedOutputs: ('photo' | 'video' | 'hybrid' | 'slideshow' | 'print')[];
  exportStatus: 'captured' | 'exported' | 'incomplete';
  durationSeconds?: number;
}

export interface AppSettings {
  brandName: string;
  defaultCountdown: 3 | 5 | 10;
  defaultFormat: 'image/png' | 'image/jpeg';
  defaultMirror: boolean;
  enableQrSharing: boolean;
  retentionDays: number;
  adminPin: string;
  soundEnabled: boolean;
  soundVolume: number; // 0 to 100
  soundPreset: SoundPreset;
  customCountdownSoundUrl?: string;
  customShutterSoundUrl?: string;
  branding: EventBrandingConfig;
  defaultPhotoResolution: PhotoResolutionPreset;
  defaultVideoResolution: VideoResolutionPreset;
  defaultVideoEffect: VideoEffectId;
  customMusicUrl?: string;
  customMusicName?: string;
  cameraSource: 'webcam' | 'dslr' | 'webcam_flash';
  flashRecycleDelayMs: number;
  flashDetection?: FlashDetectionConfig;
  videoCameraSource?: 'preview' | 'external_webcam';
  videoDeviceId?: string | null;
  videoDurationSeconds?: 3 | 5 | 10;
  previewBrightness?: number; // visual-only CSS brightness multiplier (1.0 - 2.5)
}

export interface FlashDetectionConfig {
  sensitivity: number; // 0.1 to 1.0
  brightnessThreshold: number; // 0 to 255 absolute luminance
  minBrightnessIncrease: number; // minimum delta over baseline
  cooldownMs: number; // prevent duplicate triggers from one flash
  selectionWindowFrames: number; // frames buffered around detection
  timeoutMs: number; // max wait for flash after countdown
}

export type CanonCameraState =
  | 'DISCONNECTED'
  | 'INITIALIZED'
  | 'CONNECTED'
  | 'LIVE_VIEW_STARTING'
  | 'LIVE_VIEW_ACTIVE'
  | 'CAPTURING'
  | 'ERROR';

export interface CameraDevice {
  deviceId: string;
  model: string;
  portName: string;
}

export interface CameraStatus {
  state: CanonCameraState;
  initialized: boolean;
  connected: boolean;
  liveViewActive: boolean;
  cameraModel: string;
  portName: string;
  measuredFps: number;
  lastCaptureAt: string | null;
  lastError: string | null;
}

export interface CaptureResult {
  captureId: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  capturedAt: string;
  dataUrl?: string;
}

export type AutofocusStatus =
  | 'idle'
  | 'focusing'
  | 'locked'
  | 'failed'
  | 'unsupported'
  | 'timeout';

export interface AutofocusResult {
  supported: boolean;
  locked: boolean;
  status: AutofocusStatus;
  message?: string;
}

export interface DslrExposureProperty {
  key: 'iso' | 'shutterSpeed' | 'aperture' | 'whiteBalance' | 'exposureCompensation';
  label: string;
  supported: boolean;
  current: string;
  options: string[];
}

export interface DslrExposureSettings {
  properties: DslrExposureProperty[];
}

export interface CanonCameraAPI {
  initialize: () => Promise<CameraStatus>;
  discover: () => Promise<CameraDevice[]>;
  connect: (deviceId?: string) => Promise<CameraStatus>;
  disconnect: () => Promise<void>;
  getStatus: () => Promise<CameraStatus>;
  startLiveView: () => Promise<void>;
  stopLiveView: () => Promise<void>;
  capturePhoto: () => Promise<CaptureResult>;
  autofocus?: () => Promise<AutofocusResult>;
  getExposureSettings?: () => Promise<DslrExposureSettings>;
  setExposureSetting?: (
    key: DslrExposureProperty['key'],
    value: string
  ) => Promise<{ ok: boolean; current?: string; error?: string }>;
  resetExposureSettings?: () => Promise<DslrExposureSettings>;
  onStatusChanged: (callback: (status: CameraStatus) => void) => () => void;
  onLiveViewFrame: (callback: (base64Jpeg: string) => void) => () => void;
  onCaptureProgress: (callback: (info: { captureId?: string; stage: string }) => void) => () => void;
  onCaptureCompleted: (callback: (result: CaptureResult) => void) => () => void;
  onError: (callback: (err: { message: string }) => void) => () => void;
}

declare global {
  interface Window {
    cameraAPI?: CanonCameraAPI;
    electronAPI?: {
      isElectron: boolean;
      getAppInfo: () => Promise<{
        version: string;
        platform: string;
        isPackaged: boolean;
        dataDir: string;
      }>;
    };
  }
}
