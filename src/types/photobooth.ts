export type TemplateCategory =
  | 'Classic Photo Strip'
  | 'Minimal & Modern'
  | 'Colorful & Playful'
  | 'Wedding'
  | 'Birthday Party'
  | 'Corporate Event'
  | 'Campus Event';

export type BorderStyle = 'none' | 'filmstrip' | 'solid' | 'polaroid';

export type DecorationPreset = 'none' | 'sparkles' | 'hearts' | 'confetti' | 'stars';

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
  imageDataUrl: string; // Stored in IndexedDB locally or public URL from Supabase Storage
  fileType: 'image/png' | 'image/jpeg';
  caption?: string;
  expiresAt?: string | null;
  createdAt: string;
}

export interface AppSettings {
  brandName: string;
  defaultCountdown: 3 | 5 | 10;
  defaultFormat: 'image/png' | 'image/jpeg';
  defaultMirror: boolean;
  enableQrSharing: boolean;
  retentionDays: number;
  adminPin: string;
}
