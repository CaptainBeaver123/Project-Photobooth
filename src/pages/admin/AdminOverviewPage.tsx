import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarHeart,
  Camera,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
} from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useBooth } from '../../context/BoothContext';
import { loadAllPhotoSessions } from '../../services/storage';
import type { PhotoSessionRecord } from '../../types/photobooth';

export const AdminOverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { events, templates } = useBooth();
  const [sessions, setSessions] = useState<PhotoSessionRecord[]>([]);

  useEffect(() => {
    loadAllPhotoSessions().then(setSessions);
  }, []);

  const activeEvents = events.filter((e) => e.status === 'active').length;
  const activeTemplates = templates.filter((t) => t.isActive).length;

  const stats = [
    {
      label: 'Total Events',
      value: events.length,
      sub: `${activeEvents} active`,
      icon: CalendarHeart,
      color: 'bg-[#EDE9FE] text-[#8B5CF6]',
    },
    {
      label: 'Total Photos',
      value: sessions.length,
      sub: 'Completed sessions',
      icon: ImageIcon,
      color: 'bg-rose-100 text-rose-600',
    },
    {
      label: 'Active Templates',
      value: activeTemplates,
      sub: `of ${templates.length} total`,
      icon: LayoutGrid,
      color: 'bg-sky-100 text-sky-600',
    },
  ];

  return (
    <AdminLayout
      title="Dashboard Overview"
      subtitle="Real-time summary of your photobooth events, templates, and captured photos."
      actions={
        <Button
          variant="primary"
          size="md"
          onClick={() => navigate('/admin/events')}
          iconLeft={<Plus className="h-4 w-4" />}
        >
          New Event
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-6">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="flex items-center gap-4">
              <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${s.color}`}>
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#77768A]">
                  {s.label}
                </div>
                <div className="text-2xl font-extrabold text-[#25243A]">{s.value}</div>
                <div className="text-xs text-[#77768A]">{s.sub}</div>
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#25243A]">Recent Activity</h2>
          <Link
            to="/admin/gallery"
            className="text-xs font-semibold text-[#8B5CF6] hover:underline"
          >
            View All Photos →
          </Link>
        </div>

        {sessions.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#77768A]">
            No photo sessions recorded yet. Open the{' '}
            <Link to="/booth" className="font-semibold text-[#8B5CF6] underline">
              Photobooth
            </Link>{' '}
            to capture your first strip!
          </div>
        ) : (
          <div className="divide-y divide-[#25243A]/8">
            {sessions.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAFAFC] border border-[#25243A]/8 text-[#8B5CF6]">
                    <Camera className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#25243A]">
                      {item.templateName}
                    </div>
                    <div className="text-xs text-[#77768A]">
                      {item.eventName || 'General Booth'} ·{' '}
                      {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
                <Badge variant="mint">Completed</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </AdminLayout>
  );
};
