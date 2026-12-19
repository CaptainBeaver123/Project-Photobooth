import React from 'react';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { DEFAULT_FRAMING, type FramingConfig } from '../../types/photobooth';

interface FramingEditorPanelProps {
  slotIndex: number;
  mediaKind: 'photo' | 'video';
  framing: FramingConfig;
  onChange: (next: FramingConfig) => void;
  onApplyToAll: () => void;
}

export const FramingEditorPanel: React.FC<FramingEditorPanelProps> = ({
  slotIndex,
  mediaKind,
  framing,
  onChange,
  onApplyToAll,
}) => {
  return (
    <div className="rounded-2xl bg-[#FAFAFC] p-4 border border-[#25243A]/10 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-[#25243A]">
            Adjust Your Frame — Slot #{slotIndex + 1} ({mediaKind === 'video' ? 'Video' : 'Photo'})
          </h3>
          <p className="text-[11px] text-[#77768A]">
            Drag directly on the slot or use the controls below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_FRAMING })}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#8B5CF6] hover:underline cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            onChange({
              ...framing,
              scale: Math.min(2.5, Number((framing.scale + 0.15).toFixed(2))),
            })
          }
          iconLeft={<ZoomIn className="h-3.5 w-3.5" />}
        >
          Zoom In
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            onChange({
              ...framing,
              scale: Math.max(0.8, Number((framing.scale - 0.15).toFixed(2))),
            })
          }
          iconLeft={<ZoomOut className="h-3.5 w-3.5" />}
        >
          Zoom Out
        </Button>
        <Button
          variant={framing.fitMode === 'cover' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => onChange({ ...framing, fitMode: 'cover' })}
          iconLeft={<Maximize2 className="h-3.5 w-3.5" />}
        >
          Fill Frame
        </Button>
        <Button
          variant={framing.fitMode === 'contain' ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => onChange({ ...framing, fitMode: 'contain' })}
          iconLeft={<Minimize2 className="h-3.5 w-3.5" />}
        >
          Fit to Frame
        </Button>
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="text-xs font-medium text-[#77768A]">
          Zoom: {framing.scale.toFixed(1)}× · Offset: ({framing.offsetX}%, {framing.offsetY}%)
        </span>
        <button
          type="button"
          onClick={onApplyToAll}
          className="text-xs font-semibold text-[#25243A] hover:text-[#8B5CF6] underline cursor-pointer"
        >
          Apply to All
        </button>
      </div>
    </div>
  );
};
