import React from 'react';
import { AlertTriangle, CheckCircle2, Zap } from 'lucide-react';
import type { FlashDetectionConfig } from '../../types/photobooth';
import type { FlashDiagnostics } from '../../hooks/useWebcamFlashCamera';

interface FlashDetectionPanelProps {
  config: FlashDetectionConfig;
  diagnostics: FlashDiagnostics;
  testMode: boolean;
  onToggleTestMode: () => void;
  onChangeConfig: (next: FlashDetectionConfig) => void;
}

export const FlashDetectionPanel: React.FC<FlashDetectionPanelProps> = ({
  config,
  diagnostics,
  testMode,
  onToggleTestMode,
  onChangeConfig,
}) => {
  const brightnessPct = Math.min(100, Math.round((diagnostics.currentBrightness / 255) * 100));
  const thresholdPct = Math.min(100, Math.round((config.brightnessThreshold / 255) * 100));

  return (
    <div className="rounded-2xl border border-amber-400/30 bg-amber-50/60 p-3.5 text-xs space-y-3">
      <div className="flex items-center justify-between">
        <span className="font-bold text-[#25243A] inline-flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-amber-500" />
          Flash Detection (Experimental)
        </span>
        <button
          type="button"
          onClick={onToggleTestMode}
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
            testMode
              ? 'bg-amber-500 text-white'
              : 'bg-white text-[#25243A] border border-[#25243A]/15'
          }`}
        >
          {testMode ? 'Test Mode: ON' : 'Test Flash'}
        </button>
      </div>

      {/* Live Brightness Bar */}
      <div className="space-y-1">
        <div className="flex justify-between text-[11px] text-[#77768A]">
          <span>Brightness: <strong className="text-[#25243A]">{diagnostics.currentBrightness}</strong> / 255</span>
          <span>Base: {diagnostics.baselineBrightness} · {diagnostics.fps} FPS</span>
        </div>
        <div className="relative h-2.5 w-full rounded-full bg-[#25243A]/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-amber-400 transition-all duration-100"
            style={{ width: `${brightnessPct}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-rose-500"
            style={{ left: `${thresholdPct}%` }}
            title={`Threshold: ${config.brightnessThreshold}`}
          />
        </div>
      </div>

      {diagnostics.streamFrozen && (
        <div className="flex items-center gap-1.5 rounded-xl bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Stream appears frozen. Check Canon EOS Webcam Utility.</span>
        </div>
      )}

      {/* Configurable Thresholds */}
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-[#77768A]">Threshold ({config.brightnessThreshold})</span>
          <input
            type="range"
            min={80}
            max={245}
            value={config.brightnessThreshold}
            onChange={(e) =>
              onChangeConfig({ ...config, brightnessThreshold: Number(e.target.value) })
            }
            className="w-full accent-[#8B5CF6]"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-[#77768A]">Min Spike (+{config.minBrightnessIncrease})</span>
          <input
            type="range"
            min={10}
            max={120}
            value={config.minBrightnessIncrease}
            onChange={(e) =>
              onChangeConfig({ ...config, minBrightnessIncrease: Number(e.target.value) })
            }
            className="w-full accent-[#8B5CF6]"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-[#77768A]">Sensitivity ({Math.round(config.sensitivity * 100)}%)</span>
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round(config.sensitivity * 100)}
            onChange={(e) =>
              onChangeConfig({ ...config, sensitivity: Number(e.target.value) / 100 })
            }
            className="w-full accent-[#8B5CF6]"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-[#77768A]">Cooldown ({config.cooldownMs}ms)</span>
          <input
            type="number"
            min={300}
            max={5000}
            step={100}
            value={config.cooldownMs}
            onChange={(e) =>
              onChangeConfig({ ...config, cooldownMs: Math.max(300, Number(e.target.value) || 1500) })
            }
            className="w-full rounded-lg border border-[#25243A]/15 bg-white px-2 py-1 text-[11px] text-[#25243A]"
          />
        </label>
      </div>

      {/* Last Flash Test Diagnostic */}
      {diagnostics.lastEvent && (
        <div className="space-y-1.5 border-t border-amber-400/25 pt-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {diagnostics.lastEvent.flashCapturedInFrame
                ? `Flash captured (+${diagnostics.lastEvent.delta})`
                : `Triggered (low delta +${diagnostics.lastEvent.delta})`}
            </span>
            <span className="text-[#77768A]">
              {diagnostics.lastEvent.brightnessBefore} → {diagnostics.lastEvent.brightnessAfter}
            </span>
          </div>
          <img
            src={diagnostics.lastEvent.dataUrl}
            alt="Last detected flash frame"
            className="w-full rounded-xl border border-[#25243A]/10 object-cover aspect-video"
          />
        </div>
      )}
    </div>
  );
};
