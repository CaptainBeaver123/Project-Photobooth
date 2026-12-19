import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { DEFAULT_TEMPLATES } from '../config/templates';
import {
  loadEvents,
  loadSettings,
  loadTemplates,
  saveSettings as persistSettings,
  saveTemplates as persistTemplates,
} from '../services/storage';
import type {
  AppSettings,
  BoothEvent,
  CapturedPhoto,
  CaptureSlotMedia,
  DecorationPreset,
  FramingConfig,
  TemplateConfig,
} from '../types/photobooth';

interface BoothContextValue {
  settings: AppSettings;
  updateSettings: (next: AppSettings) => void;
  templates: TemplateConfig[];
  updateTemplates: (next: TemplateConfig[]) => Promise<void>;
  events: BoothEvent[];
  refreshEvents: () => Promise<void>;
  selectedEventId: string | null;
  setSelectedEventId: (id: string | null) => void;
  selectedEvent: BoothEvent | null;
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  mirrorPreview: boolean;
  setMirrorPreview: (val: boolean) => void;
  countdownSeconds: 3 | 5 | 10;
  setCountdownSeconds: (sec: 3 | 5 | 10) => void;
  soundMuted: boolean;
  setSoundMuted: (muted: boolean) => void;
  activeSessionId: string;
  captureProcedure: 'auto' | 'manual';
  setCaptureProcedure: (proc: 'auto' | 'manual') => void;
  retakeSlotIndex: number | null;
  setRetakeSlotIndex: (idx: number | null) => void;
  selectedTemplate: TemplateConfig;
  setSelectedTemplateId: (id: string) => void;
  captureSlots: CaptureSlotMedia[];
  setCaptureSlots: React.Dispatch<React.SetStateAction<CaptureSlotMedia[]>>;
  capturedPhotos: CapturedPhoto[];
  setCapturedPhotos: React.Dispatch<React.SetStateAction<CapturedPhoto[]>>;
  setSlotOutputType: (slotIndex: number, type: 'photo' | 'video') => void;
  updateSlotFraming: (
    slotIndex: number,
    mediaKind: 'photo' | 'video',
    framing: FramingConfig
  ) => void;
  applyFramingToAll: (framing: FramingConfig) => void;
  customBgColor: string | null;
  setCustomBgColor: (color: string | null) => void;
  customDecoration: DecorationPreset | null;
  setCustomDecoration: (preset: DecorationPreset | null) => void;
  customCaption: string;
  setCustomCaption: (caption: string) => void;
  resetSession: () => void;
}

const BoothContext = createContext<BoothContextValue | undefined>(undefined);

export const BoothProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [templates, setTemplates] = useState<TemplateConfig[]>(DEFAULT_TEMPLATES);
  const [events, setEvents] = useState<BoothEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [mirrorPreview, setMirrorPreview] = useState<boolean>(
    () => loadSettings().defaultMirror
  );
  const [countdownSeconds, setCountdownSeconds] = useState<3 | 5 | 10>(
    () => loadSettings().defaultCountdown
  );
  const [soundMuted, setSoundMuted] = useState<boolean>(
    () => !loadSettings().soundEnabled
  );
  const [activeSessionId, setActiveSessionId] = useState<string>(
    () => `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const [captureProcedure, setCaptureProcedure] = useState<'auto' | 'manual'>('auto');
  const [retakeSlotIndex, setRetakeSlotIndex] = useState<number | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    DEFAULT_TEMPLATES[0].id
  );
  const [captureSlots, setCaptureSlots] = useState<CaptureSlotMedia[]>([]);
  const [customBgColor, setCustomBgColor] = useState<string | null>(null);
  const [customDecoration, setCustomDecoration] =
    useState<DecorationPreset | null>(null);
  const [customCaption, setCustomCaption] = useState<string>('');

  const refreshEvents = useCallback(async () => {
    const loaded = await loadEvents();
    setEvents(loaded);
  }, []);

  useEffect(() => {
    loadTemplates().then((loaded) => {
      if (loaded.length > 0) {
        setTemplates(loaded);
      }
    });
    refreshEvents();
  }, [refreshEvents]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    persistSettings(next);
  }, []);

  const updateTemplates = useCallback(async (next: TemplateConfig[]) => {
    setTemplates(next);
    await persistTemplates(next);
  }, []);

  const selectedTemplate =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.isActive) ||
    templates[0];

  const selectedEvent =
    events.find((e) => e.id === selectedEventId && e.status === 'active') || null;

  const capturedPhotos: CapturedPhoto[] = useMemo(
    () =>
      captureSlots
        .filter((s) => Boolean(s.photo))
        .map((s) => ({
          id: s.photo!.id,
          dataUrl: s.photo!.url,
          capturedAt: s.photo!.capturedAt,
        })),
    [captureSlots]
  );

  const setCapturedPhotos: React.Dispatch<React.SetStateAction<CapturedPhoto[]>> =
    useCallback((action) => {
      setCaptureSlots((prev) => {
        const currentPhotos: CapturedPhoto[] = prev
          .filter((s) => Boolean(s.photo))
          .map((s) => ({
            id: s.photo!.id,
            dataUrl: s.photo!.url,
            capturedAt: s.photo!.capturedAt,
          }));
        const nextPhotos =
          typeof action === 'function' ? action(currentPhotos) : action;

        if (nextPhotos.length === 0) {
          prev.forEach((s) => {
            if (s.video?.url.startsWith('blob:')) {
              URL.revokeObjectURL(s.video.url);
            }
          });
          return [];
        }

        return nextPhotos.map((p, idx) => ({
          slotIndex: idx,
          id: prev[idx]?.id || `slot_${idx}_${Date.now()}`,
          photo: {
            id: p.id,
            kind: 'photo',
            url: p.dataUrl,
            mimeType: 'image/jpeg',
            capturedAt: p.capturedAt,
          },
          video: prev[idx]?.video,
          selectedType: prev[idx]?.selectedType || 'photo',
          capturedAt: p.capturedAt,
        }));
      });
    }, []);

  const setSlotOutputType = useCallback(
    (slotIndex: number, type: 'photo' | 'video') => {
      setCaptureSlots((prev) =>
        prev.map((slot, idx) =>
          idx === slotIndex ? { ...slot, selectedType: type } : slot
        )
      );
    },
    []
  );

  const updateSlotFraming = useCallback(
    (slotIndex: number, mediaKind: 'photo' | 'video', framing: FramingConfig) => {
      setCaptureSlots((prev) =>
        prev.map((slot, idx) => {
          if (idx !== slotIndex) return slot;
          return mediaKind === 'photo'
            ? { ...slot, photoFraming: framing }
            : { ...slot, videoFraming: framing };
        })
      );
    },
    []
  );

  const applyFramingToAll = useCallback((framing: FramingConfig) => {
    setCaptureSlots((prev) =>
      prev.map((slot) => ({
        ...slot,
        photoFraming: { ...framing },
        videoFraming: { ...framing },
      }))
    );
  }, []);

  const resetSession = useCallback(() => {
    setCaptureSlots((prev) => {
      prev.forEach((s) => {
        if (s.video?.url.startsWith('blob:')) {
          URL.revokeObjectURL(s.video.url);
        }
      });
      return [];
    });
    setActiveSessionId(
      `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    );
    setRetakeSlotIndex(null);
    setCustomBgColor(null);
    setCustomDecoration(null);
    setCustomCaption('');
  }, []);

  return (
    <BoothContext.Provider
      value={{
        settings,
        updateSettings,
        templates,
        updateTemplates,
        events,
        refreshEvents,
        selectedEventId,
        setSelectedEventId,
        selectedEvent,
        selectedDeviceId,
        setSelectedDeviceId,
        mirrorPreview,
        setMirrorPreview,
        countdownSeconds,
        setCountdownSeconds,
        soundMuted,
        setSoundMuted,
        activeSessionId,
        captureProcedure,
        setCaptureProcedure,
        retakeSlotIndex,
        setRetakeSlotIndex,
        selectedTemplate,
        setSelectedTemplateId,
        captureSlots,
        setCaptureSlots,
        capturedPhotos,
        setCapturedPhotos,
        setSlotOutputType,
        updateSlotFraming,
        applyFramingToAll,
        customBgColor,
        setCustomBgColor,
        customDecoration,
        setCustomDecoration,
        customCaption,
        setCustomCaption,
        resetSession,
      }}
    >
      {children}
    </BoothContext.Provider>
  );
};

export function useBooth() {
  const ctx = useContext(BoothContext);
  if (!ctx) {
    throw new Error('useBooth must be used within BoothProvider');
  }
  return ctx;
}
