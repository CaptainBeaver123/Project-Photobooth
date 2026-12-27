import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  Edit3,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import {
  deletePhotoSession,
  deleteSessionHistoryById,
  loadAllPhotoSessions,
  loadSessionHistory,
  upsertSessionHistory,
} from '../../services/storage';
import type { PhotoSessionRecord, SessionHistoryRecord } from '../../types/photobooth';

type DateFilter = 'all' | 'today' | '7d' | '30d';
type OutputFilter = 'all' | 'photo' | 'video' | 'hybrid';

type SessionWithMedia = SessionHistoryRecord & {
  displayName: string;
  outputKind: 'photo' | 'video' | 'hybrid';
  media: PhotoSessionRecord[];
  thumbnailUrl?: string;
};

const NAME_STORAGE_KEY = 'photobooth_session_display_names_v1';

function loadDisplayNames(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NAME_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveDisplayName(sessionId: string, name: string): void {
  const map = loadDisplayNames();
  map[sessionId] = name;
  localStorage.setItem(NAME_STORAGE_KEY, JSON.stringify(map));
}

function deriveOutputKind(
  rec: SessionHistoryRecord,
  media: PhotoSessionRecord[]
): 'photo' | 'video' | 'hybrid' {
  const hasVideo =
    rec.generatedOutputs.includes('video') ||
    rec.generatedOutputs.includes('hybrid') ||
    media.some((m) => m.mediaType === 'video');
  const hasPhoto =
    rec.generatedOutputs.includes('photo') ||
    media.some((m) => m.mediaType === 'image');
  if (rec.generatedOutputs.includes('hybrid') || (hasVideo && hasPhoto)) {
    return 'hybrid';
  }
  if (hasVideo) return 'video';
  return 'photo';
}

export const SessionGalleryPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { settings } = useBooth();

  const [sessions, setSessions] = useState<SessionWithMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [outputFilter, setOutputFilter] = useState<OutputFilter>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [selectedSession, setSelectedSession] = useState<SessionWithMedia | null>(null);
  const [previewMedia, setPreviewMedia] = useState<PhotoSessionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SessionWithMedia | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [history, mediaList] = await Promise.all([
        loadSessionHistory(),
        loadAllPhotoSessions(),
      ]);
      const names = loadDisplayNames();

      const merged: SessionWithMedia[] = history.map((rec) => {
        const recTime = new Date(rec.createdAt).getTime();
        const related = mediaList.filter((m) => {
          if (m.templateId !== rec.templateId) return false;
          const mTime = new Date(m.createdAt).getTime();
          return Math.abs(mTime - recTime) < 1000 * 60 * 30;
        });
        const imgMedia = related.find((m) => m.mediaType === 'image' && m.imageDataUrl);
        return {
          ...rec,
          displayName: names[rec.sessionId] || rec.templateName || rec.sessionId,
          outputKind: deriveOutputKind(rec, related),
          media: related,
          thumbnailUrl: imgMedia?.imageDataUrl,
        };
      });

      setSessions(merged);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load saved sessions.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const list = sessions.filter((s) => {
      if (outputFilter !== 'all' && s.outputKind !== outputFilter) return false;

      if (dateFilter !== 'all') {
        const ageMs = now - new Date(s.createdAt).getTime();
        const day = 1000 * 60 * 60 * 24;
        if (dateFilter === 'today' && ageMs > day) return false;
        if (dateFilter === '7d' && ageMs > day * 7) return false;
        if (dateFilter === '30d' && ageMs > day * 30) return false;
      }

      if (q) {
        const dateStr = new Date(s.createdAt).toLocaleDateString().toLowerCase();
        const haystack = `${s.displayName} ${s.sessionId} ${s.templateName} ${dateStr}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
    return list;
  }, [dateFilter, outputFilter, search, sessions, sortOrder]);

  const handleRename = async () => {
    if (!selectedSession || !renameValue.trim()) return;
    const trimmed = renameValue.trim();
    saveDisplayName(selectedSession.sessionId, trimmed);
    await upsertSessionHistory({
      sessionId: selectedSession.sessionId,
      createdAt: selectedSession.createdAt,
      templateId: selectedSession.templateId,
      templateName: selectedSession.templateName,
      captureProcedure: selectedSession.captureProcedure,
      completedSlots: selectedSession.completedSlots,
      generatedOutputs: selectedSession.generatedOutputs,
      exportStatus: selectedSession.exportStatus,
      durationSeconds: selectedSession.durationSeconds,
    }).catch(() => {});
    setSessions((prev) =>
      prev.map((s) =>
        s.sessionId === selectedSession.sessionId ? { ...s, displayName: trimmed } : s
      )
    );
    setSelectedSession((prev) => (prev ? { ...prev, displayName: trimmed } : null));
    setIsRenaming(false);
    showToast('Session renamed.', 'success');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSessionHistoryById(deleteTarget.sessionId);
      for (const m of deleteTarget.media) {
        await deletePhotoSession(m).catch(() => {});
      }
      setSessions((prev) =>
        prev.filter((s) => s.sessionId !== deleteTarget.sessionId)
      );
      if (selectedSession?.sessionId === deleteTarget.sessionId) {
        setSelectedSession(null);
      }
      setDeleteTarget(null);
      showToast('Session deleted.', 'success');
    } catch {
      showToast('Failed to delete session.', 'error');
    }
  };

  const handleDownloadMedia = (m: PhotoSessionRecord) => {
    const src = m.imageDataUrl || '';
    if (!src) return;
    const ext = m.mediaType === 'video' ? 'webm' : 'png';
    const a = document.createElement('a');
    a.href = src;
    a.download = `${m.templateName.replace(/\s+/g, '_')}_${m.id}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-8">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <FolderOpen className="h-3.5 w-3.5" /> Session Archive
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Session Gallery
            </h1>
            <p className="text-sm text-[#77768A]">
              Browse, review, rename, and download assets from saved photobooth sessions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="md"
              onClick={() => navigate('/')}
              iconLeft={<ArrowLeft className="h-4 w-4" />}
            >
              Home
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => void loadGallery()}
              iconLeft={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />}
            >
              Refresh Gallery
            </Button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <Card className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#77768A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search session name, ID, date, or template..."
              className="w-full rounded-full border border-[#25243A]/12 bg-[#FAFAFC] py-2 pl-10 pr-4 text-xs font-medium text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilter)}
              className="rounded-full border border-[#25243A]/12 bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#25243A]"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              value={outputFilter}
              onChange={(e) => setOutputFilter(e.target.value as OutputFilter)}
              className="rounded-full border border-[#25243A]/12 bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#25243A]"
            >
              <option value="all">All Outputs</option>
              <option value="photo">Photo Only</option>
              <option value="video">Video Only</option>
              <option value="hybrid">Hybrid</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
              }
              className="rounded-full border border-[#25243A]/12 bg-[#FAFAFC] px-3.5 py-1.5 text-xs font-semibold text-[#25243A] hover:bg-slate-100 cursor-pointer"
            >
              Sort: {sortOrder === 'newest' ? 'Newest' : 'Oldest'}
            </button>
          </div>
        </Card>

        {/* States */}
        {loading ? (
          <div className="flex flex-1 items-center justify-center py-20">
            <LoadingSpinner label="Loading saved sessions..." />
          </div>
        ) : error ? (
          <Card className="py-12 text-center">
            <p className="text-sm font-semibold text-rose-600">{error}</p>
            <Button variant="primary" className="mt-4" onClick={() => void loadGallery()}>
              Retry
            </Button>
          </Card>
        ) : filteredSessions.length === 0 ? (
          <Card className="py-14 text-center">
            <ImageIcon className="mx-auto mb-3 h-10 w-10 text-[#A78BFA]" />
            <h2 className="text-lg font-bold text-[#25243A]">No Sessions Found</h2>
            <p className="mt-1 text-xs text-[#77768A]">
              Complete a photobooth session or adjust your search/filters.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSessions.map((session) => (
              <Card
                key={session.sessionId}
                padding="md"
                onClick={() => {
                  setSelectedSession(session);
                  setRenameValue(session.displayName);
                  setIsRenaming(false);
                }}
                className="flex flex-col gap-3 cursor-pointer transition-all hover:border-[#A78BFA]/70 hover:-translate-y-0.5"
              >
                <div className="relative flex h-44 w-full items-center justify-center overflow-hidden rounded-2xl bg-[#FAFAFC] border border-[#25243A]/8">
                  {session.thumbnailUrl ? (
                    <img
                      src={session.thumbnailUrl}
                      alt={session.displayName}
                      loading="lazy"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-[#77768A]">
                      {session.outputKind === 'video' ? (
                        <Video className="h-8 w-8 text-[#8B5CF6]" />
                      ) : (
                        <ImageIcon className="h-8 w-8 text-[#A78BFA]" />
                      )}
                      <span className="text-[11px] font-semibold">
                        {session.completedSlots} Slots Captured
                      </span>
                    </div>
                  )}

                  <div className="absolute top-2.5 right-2.5">
                    <Badge
                      variant={
                        session.outputKind === 'hybrid'
                          ? 'lavender'
                          : session.outputKind === 'video'
                          ? 'coral'
                          : 'mint'
                      }
                    >
                      {session.outputKind === 'hybrid'
                        ? 'Hybrid'
                        : session.outputKind === 'video'
                        ? 'Video Only'
                        : 'Photo Only'}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1">
                  <h2 className="truncate text-base font-bold text-[#25243A]">
                    {session.displayName}
                  </h2>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#77768A]">
                    <Calendar className="h-3 w-3" />
                    <span>{new Date(session.createdAt).toLocaleString()}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-[11px] font-semibold text-[#25243A]/80">
                    <span>{session.templateName}</span>
                    <span>·</span>
                    <span className="capitalize">{session.captureProcedure}</span>
                    <span>·</span>
                    <span>{session.completedSlots} photos</span>
                  </div>
                  <p className="truncate text-[10px] font-mono text-[#77768A]">
                    ID: {session.sessionId}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>

      {/* Session Detail Modal */}
      <Modal
        open={Boolean(selectedSession)}
        onClose={() => setSelectedSession(null)}
        title={selectedSession?.displayName || 'Session Detail'}
        subtitle={
          selectedSession
            ? `${selectedSession.templateName} · ${new Date(
                selectedSession.createdAt
              ).toLocaleString()}`
            : ''
        }
        maxWidthClass="max-w-4xl"
      >
        {selectedSession && (
          <div className="space-y-5">
            {/* Rename & Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
              {isRenaming ? (
                <div className="flex flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    className="flex-1 rounded-full border border-[#25243A]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#25243A]"
                  />
                  <Button variant="primary" size="sm" onClick={() => void handleRename()}>
                    Save
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsRenaming(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-mono text-[#77768A] border border-[#25243A]/8">
                    {selectedSession.sessionId}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setRenameValue(selectedSession.displayName);
                      setIsRenaming(true);
                    }}
                    iconLeft={<Edit3 className="h-3.5 w-3.5" />}
                  >
                    Rename Session
                  </Button>
                </div>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteTarget(selectedSession)}
                iconLeft={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                className="text-rose-600 border-rose-200 hover:bg-rose-50"
              >
                Delete Session
              </Button>
            </div>

            {/* Saved Outputs Grid */}
            {selectedSession.media.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#77768A]">
                  Saved Outputs ({selectedSession.media.length})
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {selectedSession.media.map((m) => {
                    const isVideo = m.mediaType === 'video';
                    const videoUrl = isVideo ? m.imageDataUrl || '' : '';
                    return (
                      <div
                        key={m.id}
                        className="flex flex-col gap-2 rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8"
                      >
                        {isVideo ? (
                          <video
                            src={videoUrl}
                            controls
                            playsInline
                            className="h-48 w-full rounded-xl bg-black object-contain"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewMedia(m)}
                            className="overflow-hidden rounded-xl bg-white border border-[#25243A]/6 cursor-pointer"
                          >
                            <img
                              src={m.imageDataUrl}
                              alt={m.templateName}
                              className="h-48 w-full object-contain"
                            />
                          </button>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11px] font-semibold text-[#25243A]">
                            {isVideo ? 'Video Output' : 'Template Output'}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadMedia(m)}
                            iconLeft={<Download className="h-3.5 w-3.5" />}
                          >
                            Download
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FAFAFC] p-6 text-center text-xs text-[#77768A] border border-[#25243A]/8">
                No exported output files linked to this session yet.
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Fullscreen Image Lightbox */}
      {previewMedia && previewMedia.imageDataUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
          onClick={() => setPreviewMedia(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewMedia(null)}
            aria-label="Close preview"
            className="absolute top-5 right-5 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={previewMedia.imageDataUrl}
            alt={previewMedia.templateName}
            className="max-h-[90vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Session?"
        subtitle="This action cannot be undone."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#77768A] leading-relaxed">
            Are you sure you want to delete{' '}
            <span className="font-bold text-[#25243A]">
              {deleteTarget?.displayName}
            </span>{' '}
            ({deleteTarget?.sessionId}) and all assets associated with this session?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleConfirmDelete()}
              className="bg-rose-600 hover:bg-rose-700"
            >
              Delete Session
            </Button>
          </div>
        </div>
      </Modal>
    </PastelBackdrop>
  );
};
