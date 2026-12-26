import { DEFAULT_TEMPLATES } from '../config/templates';
import { isSupabaseConfigured, STORAGE_BUCKET, supabase } from '../lib/supabase';
import type {
  AppSettings,
  BoothEvent,
  PhotoSessionRecord,
  SessionHistoryRecord,
  TemplateConfig,
} from '../types/photobooth';

const KEYS = {
  EVENTS: 'andra_booth_events_v1',
  TEMPLATES: 'andra_booth_templates_v1',
  SETTINGS: 'andra_booth_settings_v1',
  SESSIONS: 'andra_booth_sessions_v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  brandName: 'Photobooth by Encang',
  defaultCountdown: 5,
  defaultFormat: 'image/png',
  defaultMirror: true,
  enableQrSharing: false,
  retentionDays: 30,
  adminPin: '2026',
  soundEnabled: true,
  soundVolume: 80,
  soundPreset: 'classic',
  defaultPhotoResolution: 'original',
  defaultVideoResolution: '1080p',
  defaultVideoEffect: 'none',
  cameraSource: 'webcam',
  flashRecycleDelayMs: 1200,
  flashDetection: {
    sensitivity: 0.6,
    brightnessThreshold: 170,
    minBrightnessIncrease: 35,
    cooldownMs: 1500,
    selectionWindowFrames: 6,
    timeoutMs: 8000,
  },
  videoCameraSource: 'preview',
  videoDeviceId: null,
  videoDurationSeconds: 5,
  previewBrightness: 1.35,
  branding: {
    enabled: false,
    eventName: '',
    eventSubtitle: '',
    organizationName: '',
    eventDate: '',
    tagline: '',
    primaryColor: '#8B5CF6',
    applyToPhoto: true,
    applyToVideo: true,
    applyToHybrid: true,
    applyToSlideshow: true,
    applyToWelcome: false,
  },
};

// Lightweight IndexedDB helper for large photo, template & session history records
const DB_NAME = 'andra_photobooth_db';
const STORE_NAME = 'photos';
const TEMPLATES_STORE = 'templates';
const HISTORY_STORE = 'session_history';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'sharingToken' });
      }
      if (!db.objectStoreNames.contains(TEMPLATES_STORE)) {
        db.createObjectStore(TEMPLATES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: 'sessionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPutPhoto(record: PhotoSessionRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback ignored if IndexedDB is unavailable
  }
}

async function idbGetPhoto(token: string): Promise<PhotoSessionRecord | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(token);
      req.onsuccess = () => resolve((req.result as PhotoSessionRecord) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbGetAllPhotos(): Promise<PhotoSessionRecord[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as PhotoSessionRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbDeletePhoto(token: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(token);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function generateSharingToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const len = binary.length;
  const arr = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    arr[i] = binary.charCodeAt(i);
  }
  return new Blob([arr], { type: mime });
}

// --- SETTINGS ---
export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const migratedBrandName =
      parsed.brandName &&
      parsed.brandName.trim().toLowerCase() === 'photobooth by andra'
        ? DEFAULT_SETTINGS.brandName
        : parsed.brandName || DEFAULT_SETTINGS.brandName;
    const merged: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      brandName: migratedBrandName,
      branding: {
        ...DEFAULT_SETTINGS.branding,
        ...(parsed.branding || {}),
      },
    };
    if (parsed.brandName !== migratedBrandName) {
      localStorage.setItem(KEYS.SETTINGS, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

async function idbGetAllTemplates(): Promise<TemplateConfig[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TEMPLATES_STORE, 'readonly');
    const req = tx.objectStore(TEMPLATES_STORE).getAll();
    req.onsuccess = () => resolve((req.result as TemplateConfig[]) || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbReplaceAllTemplates(templates: TemplateConfig[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TEMPLATES_STORE, 'readwrite');
    const store = tx.objectStore(TEMPLATES_STORE);
    store.clear();
    for (const tpl of templates) {
      store.put(tpl);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to write templates to IndexedDB'));
  });
}

// --- TEMPLATES ---
export async function loadTemplates(): Promise<TemplateConfig[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('templates')
      .select('*')
      .order('created_at', { ascending: true });
    if (!error && data && data.length > 0) {
      return data.map((row: any) => ({
        ...(row.layout_config as TemplateConfig),
        id: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
        isActive: row.is_active,
      }));
    }
  }

  let stored: TemplateConfig[] = [];

  try {
    stored = await idbGetAllTemplates();
  } catch {
    stored = [];
  }

  // Backward-compatible migration: merge any templates from localStorage if IndexedDB is empty or missing them
  try {
    const raw = localStorage.getItem(KEYS.TEMPLATES);
    if (raw) {
      const lsTemplates = JSON.parse(raw) as TemplateConfig[];
      const existingIds = new Set(stored.map((t) => t.id));
      const fromLs = lsTemplates.filter((t) => !existingIds.has(t.id));
      if (fromLs.length > 0) {
        stored = [...fromLs, ...stored];
      }
    }
  } catch {
    // ignore malformed localStorage
  }

  if (stored.length === 0) {
    await idbReplaceAllTemplates(DEFAULT_TEMPLATES).catch(() => {});
    return DEFAULT_TEMPLATES;
  }

  const storedIds = new Set(stored.map((t) => t.id));
  const missingDefaults = DEFAULT_TEMPLATES.filter((t) => !storedIds.has(t.id));
  if (missingDefaults.length > 0) {
    const merged = [...missingDefaults, ...stored];
    await idbReplaceAllTemplates(merged).catch(() => {});
    return merged;
  }

  return stored;
}

export async function saveTemplates(templates: TemplateConfig[]): Promise<void> {
  // Primary local persistence in IndexedDB (handles large custom PNG/JPG data URLs reliably)
  await idbReplaceAllTemplates(templates);

  // Best-effort secondary cache in localStorage (ignore quota exceeded for large custom templates)
  try {
    localStorage.setItem(KEYS.TEMPLATES, JSON.stringify(templates));
  } catch {
    // Expected when custom templates exceed 5MB localStorage limit
  }

  if (isSupabaseConfigured && supabase) {
    for (const tpl of templates) {
      const { error } = await supabase.from('templates').upsert({
        id: tpl.id,
        name: tpl.name,
        description: tpl.description,
        category: tpl.category,
        layout_config: tpl,
        is_active: tpl.isActive,
      });
      if (error) throw new Error(error.message);
    }
  }
}

// --- EVENTS ---
export async function loadEvents(): Promise<BoothEvent[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data) {
      return data.map((row: any) => ({
        id: row.id,
        name: row.name,
        description: row.description || '',
        eventDate: row.event_date || '',
        location: row.location || '',
        brandSubtitle: row.branding_config?.brandSubtitle || '',
        primaryColor: row.branding_config?.primaryColor || '#8B5CF6',
        allowedTemplateIds: row.branding_config?.allowedTemplateIds || [],
        status: row.status === 'active' ? 'active' : 'inactive',
        createdAt: row.created_at,
      }));
    }
  }

  try {
    const raw = localStorage.getItem(KEYS.EVENTS);
    return raw ? (JSON.parse(raw) as BoothEvent[]) : [];
  } catch {
    return [];
  }
}

export async function upsertEvent(event: BoothEvent): Promise<void> {
  const existing = await loadEvents();
  const idx = existing.findIndex((e) => e.id === event.id);
  const next =
    idx >= 0
      ? existing.map((e) => (e.id === event.id ? event : e))
      : [event, ...existing];
  localStorage.setItem(KEYS.EVENTS, JSON.stringify(next));

  if (isSupabaseConfigured && supabase) {
    await supabase.from('events').upsert({
      id: event.id,
      name: event.name,
      description: event.description,
      event_date: event.eventDate || null,
      location: event.location,
      status: event.status,
      branding_config: {
        brandSubtitle: event.brandSubtitle,
        primaryColor: event.primaryColor,
        allowedTemplateIds: event.allowedTemplateIds,
      },
    });
  }
}

export async function deleteEventById(id: string): Promise<void> {
  const existing = await loadEvents();
  const next = existing.filter((e) => e.id !== id);
  localStorage.setItem(KEYS.EVENTS, JSON.stringify(next));

  if (isSupabaseConfigured && supabase) {
    await supabase.from('events').delete().eq('id', id);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// --- PHOTO & VIDEO SESSIONS & SHARING ---
export async function savePhotoSession(params: {
  eventId: string | null;
  eventName: string | null;
  templateId: string;
  templateName: string;
  imageDataUrl?: string;
  mediaBlob?: Blob;
  mediaType?: 'image' | 'video';
  fileType: string;
  caption?: string;
  retentionDays?: number;
}): Promise<{ record: PhotoSessionRecord; uploadedToCloud: boolean }> {
  const sharingToken = generateSharingToken();
  const sessionId = crypto.randomUUID ? crypto.randomUUID() : `sess_${Date.now()}`;
  const createdAt = new Date().toISOString();
  const expiresAt =
    params.retentionDays && params.retentionDays > 0
      ? new Date(Date.now() + params.retentionDays * 86400000).toISOString()
      : null;

  const isVideo =
    params.mediaType === 'video' || params.fileType.startsWith('video/');
  const blob =
    params.mediaBlob ||
    (params.imageDataUrl ? dataUrlToBlob(params.imageDataUrl) : null);

  let finalUrl = params.imageDataUrl || '';
  if (!finalUrl && blob) {
    finalUrl = await blobToDataUrl(blob);
  }
  let uploadedToCloud = false;

  if (isSupabaseConfigured && supabase && blob) {
    try {
      const ext = isVideo
        ? params.fileType.includes('mp4')
          ? 'mp4'
          : 'webm'
        : params.fileType === 'image/jpeg'
        ? 'jpg'
        : 'png';
      const storagePath = `sessions/${sharingToken}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, blob, {
          contentType: params.fileType,
          upsert: false,
        });

      if (!uploadErr) {
        const { data: pubData } = supabase.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(storagePath);

        if (pubData?.publicUrl) {
          finalUrl = pubData.publicUrl;
          uploadedToCloud = true;
        }

        await supabase.from('photo_sessions').insert({
          id: sessionId,
          event_id: params.eventId,
          template_id: params.templateId,
          sharing_token: sharingToken,
          status: 'completed',
        });

        await supabase.from('photos').insert({
          session_id: sessionId,
          storage_path: storagePath,
          file_type: params.fileType,
        });
      }
    } catch {
      uploadedToCloud = false;
    }
  }

  const record: PhotoSessionRecord = {
    id: sessionId,
    eventId: params.eventId,
    eventName: params.eventName,
    templateId: params.templateId,
    templateName: params.templateName,
    sharingToken,
    imageDataUrl: finalUrl,
    mediaType: isVideo ? 'video' : 'image',
    fileType: params.fileType,
    caption: params.caption,
    expiresAt,
    createdAt,
  };

  await idbPutPhoto(record);
  return { record, uploadedToCloud };
}

export async function getPhotoByToken(
  token: string
): Promise<PhotoSessionRecord | null> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: sessionData, error } = await supabase
        .from('photo_sessions')
        .select('*, events(name), templates(name), photos(storage_path, file_type)')
        .eq('sharing_token', token)
        .single();

      if (!error && sessionData && sessionData.photos?.[0]) {
        const photo = sessionData.photos[0];
        const { data: pubData } = supabase.storage
          .from(STORAGE_BUCKET)
          .getPublicUrl(photo.storage_path);

        return {
          id: sessionData.id,
          eventId: sessionData.event_id,
          eventName: sessionData.events?.name || null,
          templateId: sessionData.template_id,
          templateName: sessionData.templates?.name || 'Photobooth Strip',
          sharingToken: sessionData.sharing_token,
          imageDataUrl: pubData.publicUrl,
          fileType: photo.file_type || 'image/png',
          createdAt: sessionData.created_at,
        };
      }
    } catch {
      // fall back to IndexedDB
    }
  }

  return idbGetPhoto(token);
}

export async function loadAllPhotoSessions(): Promise<PhotoSessionRecord[]> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('photo_sessions')
        .select('*, events(name), templates(name), photos(storage_path, file_type)')
        .order('created_at', { ascending: false });

      if (!error && data) {
        const client = supabase;
        return data
          .filter((row: any) => row.photos && row.photos.length > 0)
          .map((row: any) => {
            const photo = row.photos[0];
            const { data: pubData } = client.storage
              .from(STORAGE_BUCKET)
              .getPublicUrl(photo.storage_path);
            return {
              id: row.id,
              eventId: row.event_id,
              eventName: row.events?.name || null,
              templateId: row.template_id,
              templateName: row.templates?.name || 'Photobooth Strip',
              sharingToken: row.sharing_token,
              imageDataUrl: pubData.publicUrl,
              fileType: photo.file_type || 'image/png',
              createdAt: row.created_at,
            };
          });
      }
    } catch {
      // fall back to IndexedDB
    }
  }

  const local = await idbGetAllPhotos();
  return local.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function deletePhotoSession(record: PhotoSessionRecord): Promise<void> {
  await idbDeletePhoto(record.sharingToken);
  if (isSupabaseConfigured && supabase) {
    await supabase.from('photo_sessions').delete().eq('id', record.id);
  }
}

// --- SESSION HISTORY & STORAGE MANAGEMENT ---
export async function loadSessionHistory(): Promise<SessionHistoryRecord[]> {
  try {
    const db = await openDb();
    const list = await new Promise<SessionHistoryRecord[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_STORE).getAll();
      req.onsuccess = () => resolve((req.result as SessionHistoryRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch {
    return [];
  }
}

export async function upsertSessionHistory(
  record: SessionHistoryRecord
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readwrite');
      tx.objectStore(HISTORY_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // non-fatal
  }
}

export async function deleteSessionHistoryById(sessionId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(HISTORY_STORE, 'readwrite');
    tx.objectStore(HISTORY_STORE).delete(sessionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getStorageSummary(): Promise<{
  usedBytes: number | null;
  quotaBytes: number | null;
  templatesCount: number;
  savedOutputsCount: number;
  historyCount: number;
  incompleteHistoryCount: number;
}> {
  let usedBytes: number | null = null;
  let quotaBytes: number | null = null;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      usedBytes = est.usage ?? null;
      quotaBytes = est.quota ?? null;
    } catch {
      // ignore
    }
  }

  const [templates, photos, history] = await Promise.all([
    loadTemplates(),
    idbGetAllPhotos(),
    loadSessionHistory(),
  ]);

  return {
    usedBytes,
    quotaBytes,
    templatesCount: templates.length,
    savedOutputsCount: photos.length,
    historyCount: history.length,
    incompleteHistoryCount: history.filter((h) => h.exportStatus === 'incomplete').length,
  };
}

export async function cleanupIncompleteHistory(): Promise<number> {
  const history = await loadSessionHistory();
  const incomplete = history.filter((h) => h.exportStatus === 'incomplete');
  for (const item of incomplete) {
    await deleteSessionHistoryById(item.sessionId);
  }
  return incomplete.length;
}

