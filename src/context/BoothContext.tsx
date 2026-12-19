import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  DecorationPreset,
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
  selectedTemplate: TemplateConfig;
  setSelectedTemplateId: (id: string) => void;
  capturedPhotos: CapturedPhoto[];
  setCapturedPhotos: React.Dispatch<React.SetStateAction<CapturedPhoto[]>>;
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
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    DEFAULT_TEMPLATES[0].id
  );
  const [capturedPhotos, setCapturedPhotos] = useState<CapturedPhoto[]>([]);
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

  const resetSession = useCallback(() => {
    setCapturedPhotos([]);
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
        selectedTemplate,
        setSelectedTemplateId,
        capturedPhotos,
        setCapturedPhotos,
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
