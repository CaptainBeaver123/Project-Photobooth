import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, Image as ImageIcon, Trash2 } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Select } from '../../components/ui/Select';
import { EmptyState, LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { deletePhotoSession, loadAllPhotoSessions } from '../../services/storage';
import type { PhotoSessionRecord } from '../../types/photobooth';

export const AdminGalleryPage: React.FC = () => {
  const { events } = useBooth();
  const { showToast } = useToast();

  const [photos, setPhotos] = useState<PhotoSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [previewItem, setPreviewItem] = useState<PhotoSessionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PhotoSessionRecord | null>(null);

  const fetchPhotos = () => {
    setLoading(true);
    loadAllPhotoSessions()
      .then(setPhotos)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchPhotos();
  }, []);

  const filtered = useMemo(() => {
    let list = [...photos];
    if (eventFilter === 'general') {
      list = list.filter((p) => !p.eventId);
    } else if (eventFilter !== 'all') {
      list = list.filter((p) => p.eventId === eventFilter);
    }
    list.sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sortOrder === 'newest' ? diff : -diff;
    });
    return list;
  }, [eventFilter, photos, sortOrder]);

  const handleDownload = (item: PhotoSessionRecord) => {
    const ext = item.fileType === 'image/jpeg' ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.href = item.imageDataUrl;
    link.download = `photobooth-${item.sharingToken.slice(0, 8)}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deletePhotoSession(deleteTarget);
    setDeleteTarget(null);
    showToast('Photo removed from gallery.', 'info');
    fetchPhotos();
  };

  return (
    <AdminLayout
      title="Photo Gallery"
      subtitle="Browse, download, or manage captured photobooth sessions across events."
    >
      <Card padding="sm" className="mb-6 flex flex-wrap items-center gap-4">
        <div className="w-full sm:w-64">
          <Select
            label="Filter by Event"
            value={eventFilter}
            onChange={setEventFilter}
            options={[
              { value: 'all', label: 'All Events' },
              { value: 'general', label: 'General Booth Sessions' },
              ...events.map((e) => ({ value: e.id, label: e.name })),
            ]}
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            label="Sort by Date"
            value={sortOrder}
            onChange={(v) => setSortOrder(v as 'newest' | 'oldest')}
            options={[
              { value: 'newest', label: 'Newest First' },
              { value: 'oldest', label: 'Oldest First' },
            ]}
          />
        </div>
      </Card>

      {loading ? (
        <LoadingSpinner label="Loading photo gallery..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="h-7 w-7" />}
          title="No Photos Found"
          description="Captured photobooth strips shared or saved during sessions will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <Card key={item.id} padding="sm" className="flex flex-col gap-3">
              <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-2xl bg-[#FAFAFC] border border-[#25243A]/8 p-2">
                <img
                  src={item.imageDataUrl}
                  alt={item.templateName}
                  className="max-h-full w-auto rounded-xl object-contain shadow-sm"
                />
              </div>

              <div className="px-1">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="lavender">
                    {item.eventName || 'General Booth'}
                  </Badge>
                  <span className="text-[11px] text-[#77768A]">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-bold text-[#25243A] truncate">
                  {item.caption || item.templateName}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => setPreviewItem(item)}
                  iconLeft={<Eye className="h-3.5 w-3.5" />}
                >
                  Preview
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleDownload(item)}
                  title="Download"
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteTarget(item)}
                  className="text-rose-500 hover:bg-rose-50"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.caption || previewItem?.templateName}
        subtitle={previewItem?.eventName || 'General Booth Session'}
      >
        {previewItem && (
          <div className="flex flex-col items-center gap-4">
            <img
              src={previewItem.imageDataUrl}
              alt="Full preview"
              className="max-h-[65vh] w-auto rounded-2xl shadow-md"
            />
            <Button
              variant="primary"
              className="w-full"
              onClick={() => handleDownload(previewItem)}
              iconLeft={<Download className="h-4 w-4" />}
            >
              Download Photo
            </Button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Photo?"
        message="This will permanently remove this photo from the gallery."
        confirmLabel="Delete Photo"
        danger
      />
    </AdminLayout>
  );
};
