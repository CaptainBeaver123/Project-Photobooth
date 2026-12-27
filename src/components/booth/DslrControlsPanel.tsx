import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import type {
  AutofocusStatus,
  CameraStatus,
  DslrExposureProperty,
} from '../../types/photobooth';

interface DslrControlsPanelProps {
  cameraStatus: CameraStatus;
}

const DEFAULT_PROPERTIES: DslrExposureProperty[] = [
  { key: 'iso', label: 'ISO', supported: false, current: 'Unavailable', options: [] },
  { key: 'shutterSpeed', label: 'Shutter Speed', supported: false, current: 'Unavailable', options: [] },
  { key: 'aperture', label: 'Aperture (f-number)', supported: false, current: 'Unavailable', options: [] },
  { key: 'whiteBalance', label: 'White Balance', supported: false, current: 'Unavailable', options: [] },
  {
    key: 'exposureCompensation',
    label: 'Exposure Compensation',
    supported: false,
    current: 'Unavailable',
    options: [],
  },
];

const AF_TIMEOUT_MS = 6000;

export const DslrControlsPanel: React.FC<DslrControlsPanelProps> = ({
  cameraStatus,
}) => {
  const [afStatus, setAfStatus] = useState<AutofocusStatus>('idle');
  const [afMessage, setAfMessage] = useState('');
  const [properties, setProperties] = useState<DslrExposureProperty[]>(DEFAULT_PROPERTIES);
  const [loadingExposure, setLoadingExposure] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [exposureError, setExposureError] = useState('');

  const loadExposureSettings = useCallback(async () => {
    const api = window.cameraAPI;
    if (!cameraStatus.connected || !api?.getExposureSettings) {
      setProperties(DEFAULT_PROPERTIES);
      return;
    }
    setLoadingExposure(true);
    setExposureError('');
    try {
      const res = await api.getExposureSettings();
      if (Array.isArray(res?.properties) && res.properties.length > 0) {
        setProperties(res.properties);
      } else {
        setProperties(DEFAULT_PROPERTIES);
      }
    } catch (err) {
      setExposureError(
        err instanceof Error ? err.message : 'Unable to read camera exposure settings.'
      );
      setProperties(DEFAULT_PROPERTIES);
    } finally {
      setLoadingExposure(false);
    }
  }, [cameraStatus.connected]);

  useEffect(() => {
    loadExposureSettings();
  }, [loadExposureSettings]);

  const handleTestAutofocus = async () => {
    const api = window.cameraAPI;
    if (!cameraStatus.connected) {
      setAfStatus('failed');
      setAfMessage('Canon EOS 7D is not connected.');
      return;
    }
    if (!api?.autofocus) {
      setAfStatus('unsupported');
      setAfMessage(
        'Autofocus control is not exposed by the active Canon EDSDK service build.'
      );
      return;
    }

    setAfStatus('focusing');
    setAfMessage('Requesting autofocus from Canon EOS 7D...');

    let timer: number | null = null;
    try {
      const result = await Promise.race([
        api.autofocus(),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(
            () => reject(new Error('Autofocus timed out.')),
            AF_TIMEOUT_MS
          );
        }),
      ]);

      if (!result.supported) {
        setAfStatus('unsupported');
        setAfMessage(result.message || 'Autofocus is unavailable with current lens/mode.');
      } else if (result.locked) {
        setAfStatus('locked');
        setAfMessage(result.message || 'Focus confirmed by Canon EOS 7D.');
      } else {
        setAfStatus('failed');
        setAfMessage(result.message || 'Focus could not be locked. Please adjust position.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Autofocus failed.';
      setAfStatus(msg.toLowerCase().includes('timed out') ? 'timeout' : 'failed');
      setAfMessage(msg);
    } finally {
      if (timer !== null) window.clearTimeout(timer);
    }
  };

  const handleChangeProperty = async (
    key: DslrExposureProperty['key'],
    value: string
  ) => {
    const api = window.cameraAPI;
    if (!api?.setExposureSetting) return;
    setUpdatingKey(key);
    setExposureError('');
    try {
      const res = await api.setExposureSetting(key, value);
      if (!res.ok) {
        setExposureError(res.error || `Failed to update ${key}.`);
        return;
      }
      setProperties((prev) =>
        prev.map((prop) =>
          prop.key === key ? { ...prop, current: res.current ?? value } : prop
        )
      );
    } catch (err) {
      setExposureError(err instanceof Error ? err.message : `Failed to update ${key}.`);
    } finally {
      setUpdatingKey(null);
    }
  };

  const handleResetExposure = async () => {
    const api = window.cameraAPI;
    if (!api?.resetExposureSettings) return;
    setLoadingExposure(true);
    setExposureError('');
    try {
      const res = await api.resetExposureSettings();
      if (Array.isArray(res?.properties) && res.properties.length > 0) {
        setProperties(res.properties);
      }
    } catch (err) {
      setExposureError(
        err instanceof Error ? err.message : 'Failed to reset camera settings.'
      );
    } finally {
      setLoadingExposure(false);
    }
  };

  const hasAnySupported = properties.some((p) => p.supported);

  return (
    <div className="space-y-4 rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] p-4">
      {/* Autofocus Test Section */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-[#8B5CF6]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#25243A]">
              DSLR Autofocus Test
            </h3>
          </div>
          <Badge variant={cameraStatus.connected ? 'mint' : 'yellow'}>
            {cameraStatus.connected ? 'Camera Connected' : 'Disconnected'}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl bg-white px-3 py-2 border border-[#25243A]/8">
            <span className="block text-[#77768A]">Autofocus Status</span>
            <span className="font-bold text-[#25243A] capitalize">{afStatus}</span>
          </div>
          <div className="rounded-xl bg-white px-3 py-2 border border-[#25243A]/8">
            <span className="block text-[#77768A]">Focus Confirmation</span>
            <span className="font-bold text-[#25243A]">
              {afStatus === 'locked'
                ? 'Focus Locked'
                : afStatus === 'focusing'
                ? 'Focusing...'
                : afStatus === 'failed' || afStatus === 'timeout'
                ? 'Focus Failed'
                : afStatus === 'unsupported'
                ? 'Unavailable'
                : 'Not Tested'}
            </span>
          </div>
        </div>

        {afMessage && (
          <div
            className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[11px] font-medium ${
              afStatus === 'locked'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : afStatus === 'focusing'
                ? 'bg-[#EDE9FE]/60 text-[#6D28D9] border border-[#8B5CF6]/20'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {afStatus === 'locked' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            )}
            <span>{afMessage}</span>
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          disabled={!cameraStatus.connected || afStatus === 'focusing'}
          onClick={handleTestAutofocus}
          iconLeft={<Crosshair className="h-3.5 w-3.5" />}
          className="w-full"
        >
          {afStatus === 'focusing'
            ? 'Focusing...'
            : afStatus === 'failed' || afStatus === 'timeout'
            ? 'Retry Autofocus'
            : 'Test Autofocus'}
        </Button>
      </div>

      {/* Exposure Settings Section */}
      <div className="space-y-2.5 pt-3 border-t border-[#25243A]/10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#8B5CF6]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#25243A]">
              DSLR Exposure Settings
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!cameraStatus.connected || loadingExposure}
              onClick={loadExposureSettings}
              aria-label="Refresh exposure settings"
              className="rounded-full p-1.5 text-[#77768A] hover:bg-white hover:text-[#25243A] disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingExposure ? 'animate-spin' : ''}`} />
            </button>
            {window.cameraAPI?.resetExposureSettings && hasAnySupported && (
              <button
                type="button"
                disabled={!cameraStatus.connected || loadingExposure}
                onClick={handleResetExposure}
                className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-[#25243A] border border-[#25243A]/10 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        {exposureError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
            {exposureError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {properties.map((prop) => (
            <div
              key={prop.key}
              className="flex flex-col gap-1 rounded-xl bg-white px-3 py-2 border border-[#25243A]/8"
            >
              <div className="flex items-center justify-between">
                <label
                  htmlFor={`dslr-${prop.key}`}
                  className="text-[11px] font-semibold text-[#25243A]"
                >
                  {prop.label}
                </label>
                {!prop.supported && (
                  <span className="text-[10px] font-medium text-[#77768A]">
                    Unavailable
                  </span>
                )}
              </div>
              <select
                id={`dslr-${prop.key}`}
                disabled={!prop.supported || updatingKey === prop.key || !cameraStatus.connected}
                value={prop.current}
                onChange={(e) => handleChangeProperty(prop.key, e.target.value)}
                className="rounded-lg border border-[#25243A]/12 bg-[#FAFAFC] px-2.5 py-1.5 text-xs font-medium text-[#25243A] disabled:opacity-50"
              >
                {prop.supported && prop.options.length > 0 ? (
                  prop.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))
                ) : (
                  <option value={prop.current}>{prop.current || 'Unavailable'}</option>
                )}
              </select>
            </div>
          ))}
        </div>

        {!hasAnySupported && (
          <p className="text-[11px] text-[#77768A]">
            Live exposure read/write requires the Canon EDSDK desktop service with exposure property handlers enabled.
          </p>
        )}
      </div>
    </div>
  );
};
