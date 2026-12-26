import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Plus, Sparkles } from 'lucide-react';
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
              Select a strip or grid design, or upload your own PNG/JPG template.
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
                onClick={() => setActiveCategory(cat)}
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
          {availableTemplates.map((tpl) => {
            const isSelected = tpl.id === selectedTemplate.id;
            return (
              <Card
                key={tpl.id}
                padding="md"
                onClick={() => setSelectedTemplateId(tpl.id)}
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
