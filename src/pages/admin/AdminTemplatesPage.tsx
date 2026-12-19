import React, { useState } from 'react';
import { Edit2, Eye, Plus, Power, Trash2 } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { TemplatePreview } from '../../components/templates/TemplatePreview';
import { CustomTemplateModal } from '../../components/templates/CustomTemplateModal';
import { useBooth } from '../../context/BoothContext';
import type { TemplateConfig } from '../../types/photobooth';

export const AdminTemplatesPage: React.FC = () => {
  const { templates, updateTemplates } = useBooth();
  const { showToast } = useToast();

  const [previewTpl, setPreviewTpl] = useState<TemplateConfig | null>(null);
  const [editTpl, setEditTpl] = useState<TemplateConfig | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editFooter, setEditFooter] = useState('');

  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TemplateConfig | null>(null);

  const toggleActive = async (tpl: TemplateConfig) => {
    const activeCount = templates.filter((t) => t.isActive).length;
    if (tpl.isActive && activeCount <= 1) {
      showToast('At least one template must remain active.', 'error');
      return;
    }

    const next = templates.map((t) =>
      t.id === tpl.id ? { ...t, isActive: !t.isActive } : t
    );
    await updateTemplates(next);
    showToast(
      `${tpl.name} ${tpl.isActive ? 'disabled' : 'enabled'}.`,
      'info'
    );
  };

  const openEdit = (tpl: TemplateConfig) => {
    setEditTpl(tpl);
    setEditName(tpl.name);
    setEditDesc(tpl.description);
    setEditFooter(tpl.footerLabel);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTpl) return;
    const next = templates.map((t) =>
      t.id === editTpl.id
        ? {
            ...t,
            name: editName.trim() || t.name,
            description: editDesc.trim(),
            footerLabel: editFooter.trim() || t.footerLabel,
          }
        : t
    );
    await updateTemplates(next);
    setEditTpl(null);
    showToast('Template metadata updated!', 'success');
  };

  const handleSaveCustom = async (newTpl: TemplateConfig) => {
    await updateTemplates([newTpl, ...templates]);
    showToast(`Custom template "${newTpl.name}" added!`, 'success');
  };

  const handleDeleteCustom = async () => {
    if (!deleteTarget) return;
    const next = templates.filter((t) => t.id !== deleteTarget.id);
    await updateTemplates(next);
    setDeleteTarget(null);
    showToast('Custom template deleted.', 'info');
  };

  return (
    <AdminLayout
      title="Template Management"
      subtitle="Enable, disable, preview, or upload custom PNG/JPG templates with green-screen cutouts."
      actions={
        <Button
          variant="primary"
          size="md"
          onClick={() => setCustomModalOpen(true)}
          iconLeft={<Plus className="h-4 w-4" />}
        >
          Add Custom Template
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {templates.map((tpl) => (
          <Card key={tpl.id} className="flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5">
                  <Badge variant={tpl.isActive ? 'mint' : 'neutral'}>
                    {tpl.isActive ? 'Enabled' : 'Disabled'}
                  </Badge>
                  {tpl.isCustom && <Badge variant="lavender">Custom</Badge>}
                </div>
                <span className="text-xs font-semibold text-[#77768A]">
                  {tpl.photoCount} Photos · {tpl.aspectRatioLabel}
                </span>
              </div>

              <div className="h-60 flex items-center justify-center rounded-2xl bg-[#FAFAFC] p-4 mb-3 border border-[#25243A]/6">
                <TemplatePreview template={tpl} />
              </div>

              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8B5CF6]">
                {tpl.category}
              </div>
              <h2 className="text-base font-bold text-[#25243A]">{tpl.name}</h2>
              <p className="mt-1 text-xs text-[#77768A]">{tpl.description}</p>
            </div>

            <div className="flex items-center gap-2 border-t border-[#25243A]/8 pt-3">
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => setPreviewTpl(tpl)}
                iconLeft={<Eye className="h-3.5 w-3.5" />}
              >
                Preview
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openEdit(tpl)}
                iconLeft={<Edit2 className="h-3.5 w-3.5" />}
              >
                Edit
              </Button>
              <Button
                variant={tpl.isActive ? 'ghost' : 'primary'}
                size="sm"
                onClick={() => toggleActive(tpl)}
                title={tpl.isActive ? 'Disable template' : 'Enable template'}
              >
                <Power className="h-3.5 w-3.5" />
              </Button>
              {tpl.isCustom && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteTarget(tpl)}
                  className="text-rose-500 hover:bg-rose-50"
                  title="Delete custom template"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewTpl)}
        onClose={() => setPreviewTpl(null)}
        title={previewTpl?.name}
        subtitle={`${previewTpl?.category} · ${previewTpl?.canvasWidth}×${previewTpl?.canvasHeight}px`}
        maxWidthClass="max-w-2xl"
      >
        {previewTpl && (
          <div className="rounded-2xl bg-[#FAFAFC] p-6 border border-[#25243A]/8">
            <TemplatePreview template={previewTpl} size="modal" />
          </div>
        )}
      </Modal>

      {/* Edit Metadata Modal */}
      <Modal
        open={Boolean(editTpl)}
        onClose={() => setEditTpl(null)}
        title="Edit Template Metadata"
      >
        <form onSubmit={saveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#77768A] mb-1">
              Template Name
            </label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>
          {!editTpl?.isCustom && (
            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Footer Label
              </label>
              <input
                type="text"
                value={editFooter}
                onChange={(e) => setEditFooter(e.target.value)}
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#77768A] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={() => setEditTpl(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <CustomTemplateModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onSave={handleSaveCustom}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteCustom}
        title="Delete Custom Template?"
        message={`Are you sure you want to remove "${deleteTarget?.name}"?`}
        confirmLabel="Delete"
        danger
      />
    </AdminLayout>
  );
};
