import React, { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Sliders, Sparkles, UploadCloud } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Select } from '../ui/Select';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import { TemplatePreview } from './TemplatePreview';
import { TEMPLATE_CATEGORIES } from '../../config/templates';
import { parseCustomTemplateImage, type ParsedCustomTemplate } from '../../utils/customTemplateParser';
import type { TemplateCategory, TemplateConfig } from '../../types/photobooth';

interface CustomTemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (template: TemplateConfig) => Promise<void>;
}

export const CustomTemplateModal: React.FC<CustomTemplateModalProps> = ({
  open,
  onClose,
  onSave,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(55);
  const [parsed, setParsed] = useState<ParsedCustomTemplate | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');

  const [name, setName] = useState('');
  const [category, setCategory] = useState<TemplateCategory>('Colorful & Playful');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setParsed(null);
      setParseError('');
      setName('');
      setDescription('');
      setSensitivity(55);
      setSaving(false);
    }
  }, [open]);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setParsing(true);
    setParseError('');

    parseCustomTemplateImage(file, sensitivity)
      .then((res) => {
        if (!cancelled) {
          setParsed(res);
          if (res.slots.length === 0) {
            setParseError(
              'No green-screen or transparent photo slots detected. Try adjusting Green Sensitivity or ensure your photo boxes are bright green (#00FF00) or transparent.'
            );
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setParseError('Could not read this image file. Please try another PNG or JPG.');
        }
      })
      .finally(() => {
        if (!cancelled) setParsing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file, sensitivity]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    if (!name) {
      const base = picked.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
      setName(base.charAt(0).toUpperCase() + base.slice(1));
    }
  };

  const previewTemplate: TemplateConfig | null = parsed
    ? {
        id: 'preview-custom',
        name: name || 'Custom Template',
        description: description || 'Custom uploaded PNG/JPG frame',
        category,
        photoCount: parsed.slots.length,
        aspectRatioLabel: `${parsed.canvasWidth}:${parsed.canvasHeight}`,
        canvasWidth: parsed.canvasWidth,
        canvasHeight: parsed.canvasHeight,
        backgroundColor: '#FFFFFF',
        accentColor: '#8B5CF6',
        textColor: '#25243A',
        borderStyle: 'none',
        decorationPreset: 'none',
        slots: parsed.slots,
        footerLabel: '',
        supportsCaption: true,
        isActive: true,
        overlayImageUrl: parsed.overlayImageUrl,
        isCustom: true,
      }
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewTemplate || parsed!.slots.length === 0) return;

    setSaving(true);
    setParseError('');
    try {
      const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
      const d = gcd(previewTemplate.canvasWidth, previewTemplate.canvasHeight);

      await onSave({
        ...previewTemplate,
        id,
        name: name.trim() || 'Custom Template',
        description:
          description.trim() ||
          `Custom ${parsed!.slots.length}-slot frame uploaded by admin.`,
        aspectRatioLabel: `${Math.round(previewTemplate.canvasWidth / d)} : ${Math.round(
          previewTemplate.canvasHeight / d
        )}`,
      });
      onClose();
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'Failed to save custom template. Storage may be full.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Custom Template (PNG / JPG)"
      subtitle="Upload a design with bright green (#00FF00) or transparent photo boxes — we'll auto-detect the photo slots!"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* File Dropzone */}
        <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#8B5CF6]/35 bg-[#FAFAFC] px-6 py-6 text-center hover:border-[#8B5CF6] hover:bg-[#EDE9FE]/20 transition-colors cursor-pointer">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EDE9FE] text-[#8B5CF6]">
            {file ? <ImagePlus className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
          </div>
          <div className="text-sm font-bold text-[#25243A]">
            {file ? file.name : 'Click to choose PNG or JPG template'}
          </div>
          <p className="mt-1 text-xs text-[#77768A]">
            Green areas will automatically become transparent photo cutouts.
          </p>
        </label>

        {parsing && <LoadingSpinner label="Detecting green-screen photo slots..." />}

        {parseError && (
          <div className="rounded-2xl bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 border border-rose-200">
            {parseError}
          </div>
        )}

        {parsed && !parsing && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
            {/* Live Auto-Detected Preview */}
            <div className="sm:col-span-5 flex flex-col items-center rounded-2xl bg-[#FAFAFC] p-4 border border-[#25243A]/8">
              <div className="mb-2 flex items-center gap-1.5">
                {parsed.slots.length > 0 ? (
                  <Badge variant="mint">
                    <CheckCircle2 className="h-3 w-3" /> {parsed.slots.length} Slots Detected
                  </Badge>
                ) : (
                  <Badge variant="coral">0 Slots Detected</Badge>
                )}
              </div>
              {previewTemplate && <TemplatePreview template={previewTemplate} />}
            </div>

            {/* Metadata & Sensitivity */}
            <div className="sm:col-span-7 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#77768A] mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Good Vibes Retro Strip"
                  className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <Select
                label="Category"
                value={category}
                onChange={(v) => setCategory(v as TemplateCategory)}
                options={TEMPLATE_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />

              <div>
                <label className="block text-xs font-semibold text-[#77768A] mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Custom uploaded frame"
                  className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
                <div className="flex items-center justify-between text-xs font-semibold text-[#25243A] mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Sliders className="h-3.5 w-3.5 text-[#8B5CF6]" />
                    Green Sensitivity
                  </span>
                  <span>{sensitivity}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={95}
                  value={sensitivity}
                  onChange={(e) => setSensitivity(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6] cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            loading={saving}
            disabled={!parsed || parsed.slots.length === 0 || parsing}
            iconLeft={<Sparkles className="h-4 w-4" />}
          >
            Save Custom Template
          </Button>
        </div>
      </form>
    </Modal>
  );
};
