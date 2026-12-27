import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { TemplatePreview } from '../../components/templates/TemplatePreview';
import { CustomTemplateModal } from '../../components/templates/CustomTemplateModal';
import { TEMPLATE_CATEGORIES } from '../../config/templates';
import { useBooth } from '../../context/BoothContext';
import type { TemplateCategory, TemplateConfig } from '../../types/photobooth';

export const TemplateSelectPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    settings,
    templates,
    updateTemplates,
    selectedTemplate,
    setSelectedTemplateId,
    selectedEvent,
    setCapturedPhotos,
  } = useBooth();

  const [activeCategory, setActiveCategory] = useState<'All' | TemplateCategory>('All');
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  const availableTemplates = useMemo(() => {
    let list = templates.filter((t) => t.isActive);
    if (selectedEvent && selectedEvent.allowedTemplateIds.length > 0) {
      const filtered = list.filter((t) =>
        selectedEvent.allowedTemplateIds.includes(t.id)
      );
      if (filtered.length > 0) list = filtered;
    }
    if (activeCategory !== 'All') {
      list = list.filter((t) => t.category === activeCategory);
    }
    return list;
  }, [activeCategory, selectedEvent, templates]);

  const previewTemplate =
    previewIndex !== null && availableTemplates[previewIndex]
      ? availableTemplates[previewIndex]
      : null;

  useEffect(() => {
    if (previewIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewIndex(null);
      } else if (e.key === 'ArrowLeft' && availableTemplates.length > 1) {
        setPreviewIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + availableTemplates.length) % availableTemplates.length
        );
      } else if (e.key === 'ArrowRight' && availableTemplates.length > 1) {
        setPreviewIndex((prev) =>
          prev === null ? null : (prev + 1) % availableTemplates.length
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [availableTemplates.length, previewIndex]);

  const handleContinue = () => {
    setCapturedPhotos([]);
    navigate('/booth/capture');
  };

  const handleSaveCustom = async (newTpl: TemplateConfig) => {
    await updateTemplates([newTpl, ...templates]);
    setSelectedTemplateId(newTpl.id);
    setActiveCategory('All');
    showToast(`Custom template "${newTpl.name}" added & selected!`, 'success');
  };

  const handleSelectFromPreview = (tpl: TemplateConfig) => {
    setSelectedTemplateId(tpl.id);
    showToast(`"${tpl.name}" selected!`, 'success');
    setPreviewIndex(null);
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 pb-24 sm:px-8">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Step 2 of 4 · Choose Layout
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Pick Your Photobooth Template
            </h1>
            <p className="text-sm text-[#77768A]">
              Click any template to preview it larger, or upload your own PNG/JPG template.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              onClick={() => navigate('/booth')}
              iconLeft={<ArrowLeft className="h-4 w-4" />}
            >
              Camera
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => setCustomModalOpen(true)}
              iconLeft={<Plus className="h-4 w-4" />}
            >
              Upload Custom
            </Button>
            <Button
              variant="primary"
              size="lg"
              onClick={handleContinue}
              iconRight={<ArrowRight className="h-4 w-4" />}
            >
              Start Taking Photos
            </Button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="mb-6 flex flex-wrap gap-2">
          {(['All', ...TEMPLATE_CATEGORIES] as const).map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setActiveCategory(cat);
                  setPreviewIndex(null);
                }}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#25243A] text-white shadow-xs'
                    : 'bg-white/90 text-[#77768A] border border-[#25243A]/10 hover:text-[#25243A]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Template Grid */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {availableTemplates.map((tpl, idx) => {
            const isSelected = tpl.id === selectedTemplate.id;
            return (
              <Card
                key={tpl.id}
                padding="md"
                onClick={() => setPreviewIndex(idx)}
                className={`group relative flex flex-col justify-between transition-all cursor-pointer ${
                  isSelected
                    ? 'ring-3 ring-[#8B5CF6] border-[#8B5CF6] shadow-[0_16px_38px_-12px_rgba(139,92,246,0.35)]'
                    : 'hover:border-[#A78BFA]/60 hover:-translate-y-0.5'
                }`}
              >
                {isSelected && (
                  <div className="absolute top-4 right-4 flex h-7 w-7 items-center justify-center rounded-full bg-[#8B5CF6] text-white shadow-sm">
                    <Check className="h-4 w-4 stroke-[3]" />
                  </div>
                )}

                <div className="h-64 flex items-center justify-center rounded-2xl bg-[#FAFAFC] p-5 mb-4 border border-[#25243A]/6">
                  <TemplatePreview template={tpl} />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8B5CF6]">
                      {tpl.category}
                    </span>
                    <span className="rounded-full bg-[#25243A]/6 px-2.5 py-0.5 text-[11px] font-semibold text-[#25243A]">
                      {tpl.photoCount} Photos · {tpl.aspectRatioLabel}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#25243A]">{tpl.name}</h2>
                  <p className="mt-1 text-xs text-[#77768A] leading-relaxed">
                    {tpl.description}
                  </p>
                </div>
              </Card>
            );
          })}
        </div>
      </main>

      {/* Expanded Template Preview Modal */}
      {previewTemplate && previewIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setPreviewIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label={previewTemplate.name}
        >
          <div
            className="relative flex w-[92vw] max-w-[1400px] h-[86vh] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl md:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={() => setPreviewIndex(null)}
              aria-label="Close Preview"
              className="absolute top-3.5 right-3.5 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-[#FAFAFC] text-[#25243A] border border-[#25243A]/10 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Large Auto-Fit Preview Stage (~75% width on desktop) */}
            <div className="relative flex flex-1 min-h-0 min-w-0 items-center justify-center bg-[#FAFAFC] p-4 sm:p-6">
              <div className="h-full w-full flex items-center justify-center min-h-0 min-w-0">
                <TemplatePreview template={previewTemplate} size="fit" />
              </div>

              {availableTemplates.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex(
                        (previewIndex - 1 + availableTemplates.length) %
                          availableTemplates.length
                      )
                    }
                    aria-label="Previous Template"
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#25243A] shadow-md border border-[#25243A]/10 hover:bg-white cursor-pointer"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex((previewIndex + 1) % availableTemplates.length)
                    }
                    aria-label="Next Template"
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#25243A] shadow-md border border-[#25243A]/10 hover:bg-white cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            {/* Info & Actions */}
            <div className="flex w-full flex-col justify-between gap-5 p-6 md:w-80 border-t md:border-t-0 md:border-l border-[#25243A]/10">
              <div className="space-y-3 pr-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="lavender">{previewTemplate.category}</Badge>
                  {previewTemplate.id === selectedTemplate.id && (
                    <Badge variant="mint">
                      <Check className="h-3 w-3" /> Selected
                    </Badge>
                  )}
                </div>
                <h2 className="text-xl font-extrabold text-[#25243A]">
                  {previewTemplate.name}
                </h2>
                <p className="text-xs text-[#77768A] leading-relaxed">
                  {previewTemplate.description}
                </p>

                <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                  <div className="rounded-xl bg-[#FAFAFC] px-3 py-2 border border-[#25243A]/8">
                    <span className="block text-[10px] font-semibold uppercase text-[#77768A]">
                      Photo Slots
                    </span>
                    <span className="font-bold text-[#25243A]">
                      {previewTemplate.photoCount} Photos
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#FAFAFC] px-3 py-2 border border-[#25243A]/8">
                    <span className="block text-[10px] font-semibold uppercase text-[#77768A]">
                      Aspect Ratio
                    </span>
                    <span className="font-bold text-[#25243A]">
                      {previewTemplate.aspectRatioLabel}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => handleSelectFromPreview(previewTemplate)}
                  iconLeft={<Check className="h-4 w-4" />}
                  className="w-full"
                >
                  {previewTemplate.id === selectedTemplate.id
                    ? 'Keep Selected'
                    : 'Select This Template'}
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => setPreviewIndex(null)}
                  className="w-full"
                >
                  Close Preview
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Next Action Pill */}
      <div className="fixed right-6 bottom-6 z-40 flex items-center gap-3 rounded-full bg-white/90 py-2 pl-4 pr-2 shadow-[0_12px_36px_-8px_rgba(37,36,58,0.28)] backdrop-blur-md border border-[#25243A]/10">
        <div className="hidden sm:flex flex-col leading-tight max-w-[180px]">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8B5CF6]">
            Selected
          </span>
          <span className="truncate text-xs font-bold text-[#25243A]">
            {selectedTemplate.name}
          </span>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={handleContinue}
          iconRight={<ArrowRight className="h-4 w-4" />}
        >
          Next
        </Button>
      </div>

      <CustomTemplateModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onSave={handleSaveCustom}
      />
    </PastelBackdrop>
  );
};
