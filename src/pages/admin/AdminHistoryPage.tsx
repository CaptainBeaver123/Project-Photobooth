import React, { useEffect, useState } from 'react';
import { Clock, HardDrive, History, Trash2 } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import {
  cleanupIncompleteHistory,
  deleteSessionHistoryById,
  getStorageSummary,
  loadSessionHistory,
} from '../../services/storage';
import type { SessionHistoryRecord } from '../../types/photobooth';

export const AdminHistoryPage: React.FC = () => {
  const { showToast } = useToast();
  const [records, setRecords] = useState<SessionHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<SessionHistoryRecord | null>(null);
  const [cleanupConfirmOpen, setCleanupConfirmOpen] = useState(false);

  const [storageInfo, setStorageInfo] = useState<{
    usedBytes: number | null;
    quotaBytes: number | null;
    templatesCount: number;
    savedOutputsCount: number;
    historyCount: number;
    incompleteHistoryCount: number;
  } | null>(null);

  const refresh = () => {
    setLoading(true);
    Promise.all([loadSessionHistory(), getStorageSummary()])
      .then(([hist, stats]) => {
        setRecords(hist);
        setStorageInfo(stats);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteSessionHistoryById(deleteTarget.sessionId);
    setDeleteTarget(null);
    showToast('Session record deleted.', 'info');
    refresh();
  };

  const handleCleanup = async () => {
    const removed = await cleanupIncompleteHistory();
    setCleanupConfirmOpen(false);
    showToast(
      `Cleaned ${removed} incomplete temporary record(s). Custom templates and saved outputs were preserved.`,
      'success'
    );
    refresh();
  };

  const formatMb = (bytes: number | null) =>
    bytes !== null ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : 'Unknown';

  return (
    <AdminLayout
      title="Session History & Storage"
      subtitle="Audit real photobooth sessions and manage local storage safely."
      actions={
        storageInfo && storageInfo.incompleteHistoryCount > 0 ? (
          <Button
            variant="outline"
            size="md"
            onClick={() => setCleanupConfirmOpen(true)}
            iconLeft={<Trash2 className="h-4 w-4 text-rose-500" />}
          >
            Clean Incomplete ({storageInfo.incompleteHistoryCount})
          </Button>
        ) : undefined
      }
    >
      {/* Storage Summary */}
      {storageInfo && (
        <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card padding="sm">
            <div className="text-[11px] font-semibold uppercase text-[#77768A]">
              Storage Used
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-lg font-extrabold text-[#25243A]">
              <HardDrive className="h-4 w-4 text-[#8B5CF6]" />
              {formatMb(storageInfo.usedBytes)}
            </div>
          </Card>
          <Card padding="sm">
            <div className="text-[11px] font-semibold uppercase text-[#77768A]">
              Protected Templates
            </div>
            <div className="mt-1 text-lg font-extrabold text-[#25243A]">
              {storageInfo.templatesCount}
            </div>
          </Card>
          <Card padding="sm">
            <div className="text-[11px] font-semibold uppercase text-[#77768A]">
              Saved Outputs
            </div>
            <div className="mt-1 text-lg font-extrabold text-[#25243A]">
              {storageInfo.savedOutputsCount}
            </div>
          </Card>
          <Card padding="sm">
            <div className="text-[11px] font-semibold uppercase text-[#77768A]">
              Recorded Sessions
            </div>
            <div className="mt-1 text-lg font-extrabold text-[#25243A]">
              {storageInfo.historyCount}
            </div>
          </Card>
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading session history..." />
      ) : records.length === 0 ? (
        <EmptyState
          icon={<History className="h-7 w-7" />}
          title="No Session History Yet"
          description="Completed photobooth capture and export sessions will be logged here automatically."
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAFAFC] border-b border-[#25243A]/8 text-[#77768A] uppercase">
                <tr>
                  <th className="px-4 py-3 font-bold">Date &amp; Time</th>
                  <th className="px-4 py-3 font-bold">Template</th>
                  <th className="px-4 py-3 font-bold">Procedure</th>
                  <th className="px-4 py-3 font-bold">Slots</th>
                  <th className="px-4 py-3 font-bold">Outputs</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  <th className="px-4 py-3 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#25243A]/6">
                {records.map((rec) => (
                  <tr key={rec.sessionId} className="hover:bg-[#FAFAFC]/60">
                    <td className="px-4 py-3 whitespace-nowrap text-[#25243A] font-medium">
                      <div>{new Date(rec.createdAt).toLocaleString()}</div>
                      {rec.durationSeconds && (
                        <div className="text-[10px] text-[#77768A] inline-flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" /> {rec.durationSeconds}s
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#25243A]">
                      {rec.templateName}
                    </td>
                    <td className="px-4 py-3 capitalize text-[#77768A]">
                      {rec.captureProcedure}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#25243A]">
                      {rec.completedSlots}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {rec.generatedOutputs.length > 0 ? (
                          rec.generatedOutputs.map((out) => (
                            <Badge key={out} variant="lavender" className="uppercase text-[10px] px-2 py-0.5">
                              {out}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-[#77768A]">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          rec.exportStatus === 'exported'
                            ? 'mint'
                            : rec.exportStatus === 'captured'
                            ? 'sky'
                            : 'neutral'
                        }
                      >
                        {rec.exportStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rec)}
                        className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="Delete record"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Session Record?"
        message="This removes the session log entry. Your saved templates will not be affected."
        confirmLabel="Delete"
        danger
      />

      <ConfirmDialog
        open={cleanupConfirmOpen}
        onClose={() => setCleanupConfirmOpen(false)}
        onConfirm={handleCleanup}
        title="Clean Incomplete Records?"
        message="This removes only incomplete/temporary session logs. Custom templates and successfully saved outputs will be preserved."
        confirmLabel="Clean Incomplete"
      />
    </AdminLayout>
  );
};
