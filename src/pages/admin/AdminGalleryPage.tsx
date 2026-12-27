import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  Video,
} from 'lucide-react';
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

type ViewMode = 'all' | 'grouped';
type AssetTypeFilter = 'all' | 'image' | 'video';

function getAssetExtension(item: PhotoSessionRecord): string {
  const ft = (item.fileType || '').toLowerCase();
  if (item.mediaType === 'video' || ft.includes('video')) {
    return ft.includes('mp4') ? 'mp4' : 'webm';
  }
  if (ft.includes('jpeg') || ft.includes('jpg')) return 'jpg';
  return 'png';
}

function getAssetFilename(item: PhotoSessionRecord): string {
  const base = (item.templateName || 'photobooth')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const shortToken = (item.sharingToken || item.id).slice(0, 8);
  return `${base || 'asset'}-${shortToken}.${getAssetExtension(item)}`;
}

function isVideoAsset(item: PhotoSessionRecord): boolean {
  return (
    item.mediaType === 'video' ||
    (item.fileType || '').toLowerCase().includes('video')
  );
}

export const AdminGalleryPage: React.FC = () => {
  const { events } = useBooth();
  const { showToast } = useToast();

  const [assets, setAssets] = useState<PhotoSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<AssetTypeFilter>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [search, setSearch] = useState('');
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PhotoSessionRecord | null>(null);

  const fetchAssets = () => {
    setLoading(true);
    loadAllPhotoSessions()
      .then((list) => {
        setAssets(list);
        setBrokenIds({});
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchAssets();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = [...assets];

    if (eventFilter === 'general') {
      list = list.filter((p) => !p.eventId);
    } else if (eventFilter !== 'all') {
      list = list.filter((p) => p.eventId === eventFilter);
    }

    if (typeFilter === 'image') {
      list = list.filter((p) => !isVideoAsset(p));
    } else if (typeFilter === 'video') {
      list = list.filter((p) => isVideoAsset(p));
    }

    if (q) {
      list = list.filter((p) => {
        const hay = `${p.caption || ''} ${p.templateName} ${p.eventName || ''} ${
          p.sharingToken || ''
        } ${p.id} ${getAssetFilename(p)}`.toLowerCase();
        return hay.includes(q);
      });
    }

    list.sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return sortOrder === 'newest' ? diff : -diff;
    });
    return list;
  }, [assets, eventFilter, search, sortOrder, typeFilter]);

  const groupedBySession = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        title: string;
        eventName: string;
        dateLabel: string;
        items: PhotoSessionRecord[];
      }
    >();
    filtered.forEach((item) => {
      const dayKey = new Date(item.createdAt).toLocaleDateString();
      const key = `${item.eventId || 'general'}__${item.templateId}__${dayKey}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, {
          key,
          title: item.templateName || 'Photobooth Session',
          eventName: item.eventName || 'General Booth',
          dateLabel: dayKey,
          items: [item],
        });
      }
    });
    return Array.from(groups.values());
  }, [filtered]);

  const previewItem =
    previewIndex !== null && filtered[previewIndex]
      ? filtered[previewIndex]
      : null;

  const handleDownload = (item: PhotoSessionRecord) => {
    const src = item.imageDataUrl;
    if (!src) {
      showToast('Asset file is not available for download.', 'error');
      return;
    }
    const link = document.createElement('a');
    link.href = src;
    link.download = getAssetFilename(item);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deletePhotoSession(deleteTarget);
    setDeleteTarget(null);
    setPreviewIndex(null);
    showToast('Asset removed from gallery.', 'info');
    fetchAssets();
  };

  const renderAssetCard = (item: PhotoSessionRecord, idx: number) => {
    const isVideo = isVideoAsset(item);
    const hasValidSrc = Boolean(item.imageDataUrl) && !brokenIds[item.id];
    const ext = getAssetExtension(item).toUpperCase();

    return (
      <Card key={item.id} padding="sm" className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setPreviewIndex(idx)}
          className="relative flex h-60 w-full items-center justify-center overflow-hidden rounded-2xl bg-[#FAFAFC] border border-[#25243A]/8 p-2 cursor-pointer"
        >
          {!hasValidSrc ? (
            <div className="flex flex-col items-center gap-1.5 text-[#77768A]">
              {isVideo ? (
                <Video className="h-8 w-8 text-[#A78BFA]" />
              ) : (
                <ImageIcon className="h-8 w-8 text-[#A78BFA]" />
              )}
              <span className="text-[11px] font-medium">Preview unavailable</span>
            </div>
          ) : isVideo ? (
            <>
              <video
                src={item.imageDataUrl}
                muted
                playsInline
                preload="metadata"
                onError={() =>
                  setBrokenIds((prev) => ({ ...prev, [item.id]: true }))
                }
                className="max-h-full w-full rounded-xl bg-black object-contain"
              />
              <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">
                VIDEO
              </span>
            </>
          ) : (
            <img
              src={item.imageDataUrl}
              alt={getAssetFilename(item)}
              loading="lazy"
              onError={() =>
                setBrokenIds((prev) => ({ ...prev, [item.id]: true }))
              }
              className="max-h-full w-auto rounded-xl object-contain shadow-sm"
            />
          )}
        </button>

        <div className="px-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Badge variant={isVideo ? 'coral' : 'lavender'}>
              {isVideo ? 'Video' : 'Photo'} · {ext}
            </Badge>
            <span className="text-[11px] text-[#77768A]">
              {new Date(item.createdAt).toLocaleDateString()}
            </span>
          </div>
          <div className="text-sm font-bold text-[#25243A] truncate">
            {item.caption || item.templateName}
          </div>
          <div className="text-[11px] text-[#77768A] truncate">
            {item.eventName || 'General Booth'} · {getAssetFilename(item)}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => setPreviewIndex(idx)}
            iconLeft={<Eye className="h-3.5 w-3.5" />}
          >
            Preview
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!item.imageDataUrl}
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
    );
  };

  return (
    <AdminLayout
      title="Photo Gallery"
      subtitle="Browse, preview, and download every saved photo, template output, and video asset."
    >
      {/* Filters & View Switcher */}
      <Card padding="sm" className="mb-6 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <label className="block text-[11px] font-semibold text-[#77768A] mb-1">
              Search Assets
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77768A]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search filename, template, event, or ID..."
                className="w-full rounded-xl border border-[#25243A]/12 bg-[#FAFAFC] py-2 pl-9 pr-3 text-xs font-medium text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
          </div>

          <div className="w-full sm:w-48">
            <Select
              label="Event"
              value={eventFilter}
              onChange={setEventFilter}
              options={[
                { value: 'all', label: 'All Events' },
                { value: 'general', label: 'General Booth' },
                ...events.map((e) => ({ value: e.id, label: e.name })),
              ]}
            />
          </div>

          <div className="w-full sm:w-40">
            <Select
              label="Asset Type"
              value={typeFilter}
              onChange={(v) => setTypeFilter(v as AssetTypeFilter)}
              options={[
                { value: 'all', label: 'All Types' },
                { value: 'image', label: 'Photos & Strips' },
                { value: 'video', label: 'Videos' },
              ]}
            />
          </div>

          <div className="w-full sm:w-40">
            <Select
              label="Sort"
              value={sortOrder}
              onChange={(v) => setSortOrder(v as 'newest' | 'oldest')}
              options={[
                { value: 'newest', label: 'Newest First' },
                { value: 'oldest', label: 'Oldest First' },
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#25243A]/8">
          <div className="inline-flex items-center rounded-full bg-[#FAFAFC] p-1 border border-[#25243A]/10">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-[#25243A] text-white'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Grid2x2 className="h-3.5 w-3.5" />
              All Assets View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                viewMode === 'grouped'
                  ? 'bg-[#25243A] text-white'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Session View
            </button>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#77768A]">
              {filtered.length} asset{filtered.length === 1 ? '' : 's'}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchAssets}
              iconLeft={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </Button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingSpinner label="Loading photo gallery..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ImageIcon className="h-7 w-7" />}
          title="No Assets Found"
          description="Captured photos, template outputs, and videos saved during sessions will appear here."
        />
      ) : viewMode === 'all' ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item, idx) => renderAssetCard(item, idx))}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedBySession.map((group) => (
            <div key={group.key} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#25243A]">
                    {group.title}
                  </h2>
                  <p className="text-xs text-[#77768A]">
                    {group.eventName} · {group.dateLabel} · {group.items.length} asset
                    {group.items.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((item) => {
                  const globalIdx = filtered.findIndex((f) => f.id === item.id);
                  return renderAssetCard(item, globalIdx);
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full Asset Preview Modal with Prev/Next */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewIndex(null)}
        title={previewItem ? getAssetFilename(previewItem) : 'Asset Preview'}
        subtitle={
          previewItem
            ? `${previewItem.eventName || 'General Booth'} · ${
                previewItem.templateName
              } · ${new Date(previewItem.createdAt).toLocaleString()}`
            : ''
        }
        maxWidthClass="max-w-3xl"
      >
        {previewItem && previewIndex !== null && (
          <div className="flex flex-col items-center gap-4">
            <div className="relative flex w-full items-center justify-center rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8 min-h-[260px]">
              {isVideoAsset(previewItem) ? (
                <video
                  src={previewItem.imageDataUrl}
                  controls
                  playsInline
                  className="max-h-[60vh] w-full rounded-xl bg-black object-contain"
                />
              ) : brokenIds[previewItem.id] || !previewItem.imageDataUrl ? (
                <div className="flex flex-col items-center gap-2 py-12 text-[#77768A]">
                  <ImageIcon className="h-10 w-10 text-[#A78BFA]" />
                  <span className="text-xs font-medium">Full preview unavailable</span>
                </div>
              ) : (
                <img
                  src={previewItem.imageDataUrl}
                  alt={getAssetFilename(previewItem)}
                  onError={() =>
                    setBrokenIds((prev) => ({ ...prev, [previewItem.id]: true }))
                  }
                  className="max-h-[62vh] w-auto max-w-full rounded-xl object-contain shadow-md"
                />
              )}

              {filtered.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex(
                        (previewIndex - 1 + filtered.length) % filtered.length
                      )
                    }
                    aria-label="Previous asset"
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#25243A] shadow-md border border-[#25243A]/10 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex((previewIndex + 1) % filtered.length)
                    }
                    aria-label="Next asset"
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#25243A] shadow-md border border-[#25243A]/10 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-[#77768A]">
              <span>
                Type: <strong className="text-[#25243A]">{isVideoAsset(previewItem) ? 'Video' : 'Image'}</strong> · Format: <strong className="text-[#25243A]">{getAssetExtension(previewItem).toUpperCase()}</strong>
              </span>
              <span>
                Item {previewIndex + 1} of {filtered.length}
              </span>
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={!previewItem.imageDataUrl}
              onClick={() => handleDownload(previewItem)}
              iconLeft={<Download className="h-4 w-4" />}
            >
              Download {isVideoAsset(previewItem) ? 'Video' : 'Photo'}
            </Button>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Asset?"
        message="This will permanently remove this asset from the gallery."
        confirmLabel="Delete Asset"
        danger
      />
    </AdminLayout>
  );
};
