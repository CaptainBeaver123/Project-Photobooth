import React, { useState } from 'react';
import {
  CalendarHeart,
  Copy,
  Edit2,
  MapPin,
  Plus,
  Power,
  Trash2,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { deleteEventById, upsertEvent } from '../../services/storage';
import type { BoothEvent } from '../../types/photobooth';

export const AdminEventsPage: React.FC = () => {
  const { events, refreshEvents, templates } = useBooth();
  const { showToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BoothEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BoothEvent | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [allowedTemplateIds, setAllowedTemplateIds] = useState<string[]>([]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setEventDate('');
    setLocation('');
    setAllowedTemplateIds(templates.map((t) => t.id));
    setModalOpen(true);
  };

  const openEdit = (ev: BoothEvent) => {
    setEditing(ev);
    setName(ev.name);
    setDescription(ev.description);
    setEventDate(ev.eventDate);
    setLocation(ev.location);
    setAllowedTemplateIds(
      ev.allowedTemplateIds.length > 0
        ? ev.allowedTemplateIds
        : templates.map((t) => t.id)
    );
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const record: BoothEvent = {
      id: editing?.id || (crypto.randomUUID ? crypto.randomUUID() : `ev_${Date.now()}`),
      name: name.trim(),
      description: description.trim(),
      eventDate,
      location: location.trim(),
      brandSubtitle: editing?.brandSubtitle || '',
      primaryColor: editing?.primaryColor || '#8B5CF6',
      allowedTemplateIds,
      status: editing?.status || 'active',
      createdAt: editing?.createdAt || new Date().toISOString(),
    };

    await upsertEvent(record);
    await refreshEvents();
    setModalOpen(false);
    showToast(editing ? 'Event updated!' : 'Event created!', 'success');
  };

  const toggleStatus = async (ev: BoothEvent) => {
    await upsertEvent({
      ...ev,
      status: ev.status === 'active' ? 'inactive' : 'active',
    });
    await refreshEvents();
    showToast(
      `Event ${ev.status === 'active' ? 'deactivated' : 'activated'}.`,
      'info'
    );
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteEventById(deleteTarget.id);
    await refreshEvents();
    setDeleteTarget(null);
    showToast('Event deleted.', 'info');
  };

  const toggleTemplate = (id: string) => {
    setAllowedTemplateIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  };

  const copyBoothLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/booth`);
    showToast('Booth link copied to clipboard!', 'success');
  };

  return (
    <AdminLayout
      title="Event Management"
      subtitle="Create and manage photobooth events, locations, and available templates."
      actions={
        <Button
          variant="primary"
          size="md"
          onClick={openCreate}
          iconLeft={<Plus className="h-4 w-4" />}
        >
          Create Event
        </Button>
      }
    >
      {events.length === 0 ? (
        <EmptyState
          icon={<CalendarHeart className="h-7 w-7" />}
          title="No Events Created Yet"
          description="Create an event (like a Wedding, Birthday, or Campus Festival) to organize photos and customize available templates."
          action={
            <Button variant="primary" onClick={openCreate} iconLeft={<Plus className="h-4 w-4" />}>
              Create First Event
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {events.map((ev) => (
            <Card key={ev.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <Badge variant={ev.status === 'active' ? 'mint' : 'neutral'}>
                    {ev.status === 'active' ? 'Active' : 'Inactive'}
                  </Badge>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={copyBoothLink}
                      title="Copy booth link"
                      className="rounded-full p-2 text-[#77768A] hover:bg-[#25243A]/5 hover:text-[#25243A] cursor-pointer"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(ev)}
                      title="Edit event"
                      className="rounded-full p-2 text-[#77768A] hover:bg-[#25243A]/5 hover:text-[#25243A] cursor-pointer"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ev)}
                      title="Delete event"
                      className="rounded-full p-2 text-rose-500 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <h2 className="text-lg font-bold text-[#25243A]">{ev.name}</h2>
                {ev.description && (
                  <p className="mt-1 text-xs text-[#77768A]">{ev.description}</p>
                )}

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-[#77768A]">
                  {ev.eventDate && <span>📅 {ev.eventDate}</span>}
                  {ev.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {ev.location}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#25243A]/8 pt-3">
                <span className="text-xs font-medium text-[#77768A]">
                  {ev.allowedTemplateIds.length || templates.length} templates enabled
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => toggleStatus(ev)}
                  iconLeft={<Power className="h-3.5 w-3.5" />}
                >
                  {ev.status === 'active' ? 'Deactivate' : 'Activate'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Event' : 'Create New Event'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#77768A] mb-1">
              Event Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Sarah & Leo Wedding"
              className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Event Date
              </label>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#77768A] mb-1">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Venue / City"
                className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#77768A] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes for this event"
              className="w-full rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#77768A] mb-2">
              Allowed Templates
            </label>
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-1">
              {templates.map((tpl) => {
                const selected = allowedTemplateIds.includes(tpl.id);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => toggleTemplate(tpl.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/12'
                    }`}
                  >
                    {tpl.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              {editing ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Event?"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
      />
    </AdminLayout>
  );
};
