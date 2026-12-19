import React, { useState } from 'react';
import { CheckCircle2, CloudOff, Save } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { useBooth } from '../../context/BoothContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { AppSettings } from '../../types/photobooth';

export const AdminSettingsPage: React.FC = () => {
  const { settings, updateSettings } = useBooth();
  const { showToast } = useToast();

  const [form, setForm] = useState<AppSettings>(settings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(form);
    showToast('Application settings saved!', 'success');
  };

  return (
    <AdminLayout
      title="Application Settings"
      subtitle="Configure default photobooth behavior, branding, QR sharing, and storage."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <Card className="lg:col-span-8">
          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                Brand Name
              </label>
              <input
                type="text"
                required
                value={form.brandName}
                onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Default Countdown"
                value={String(form.defaultCountdown)}
                onChange={(v) =>
                  setForm({ ...form, defaultCountdown: Number(v) as 3 | 5 | 10 })
                }
                options={[
                  { value: '3', label: '3 Seconds' },
                  { value: '5', label: '5 Seconds' },
                  { value: '10', label: '10 Seconds' },
                ]}
              />

              <Select
                label="Default Export Format"
                value={form.defaultFormat}
                onChange={(v) =>
                  setForm({ ...form, defaultFormat: v as 'image/png' | 'image/jpeg' })
                }
                options={[
                  { value: 'image/png', label: 'PNG (Lossless)' },
                  { value: 'image/jpeg', label: 'JPEG (Compact)' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                  Photo Retention (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={form.retentionDays}
                  onChange={(e) =>
                    setForm({ ...form, retentionDays: Number(e.target.value) || 30 })
                  }
                  className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                  Local Admin PIN
                </label>
                <input
                  type="text"
                  minLength={4}
                  value={form.adminPin}
                  onChange={(e) => setForm({ ...form, adminPin: e.target.value })}
                  className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-center justify-between rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-semibold text-[#25243A]">
                    Mirror Camera by Default
                  </div>
                  <div className="text-xs text-[#77768A]">
                    Flip webcam preview horizontally for guests
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.defaultMirror}
                  onChange={(e) =>
                    setForm({ ...form, defaultMirror: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#8B5CF6]"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-semibold text-[#25243A]">
                    Enable QR Code Sharing
                  </div>
                  <div className="text-xs text-[#77768A]">
                    Allow guests to generate QR codes to download photos on mobile
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.enableQrSharing}
                  onChange={(e) =>
                    setForm({ ...form, enableQrSharing: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#8B5CF6]"
                />
              </label>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              iconLeft={<Save className="h-4 w-4" />}
            >
              Save Settings
            </Button>
          </form>
        </Card>

        {/* Backend Status Card */}
        <Card className="lg:col-span-4 space-y-3">
          <h2 className="text-base font-bold text-[#25243A]">Backend &amp; Storage</h2>
          {isSupabaseConfigured ? (
            <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>Supabase Connected.</strong> Photos, events, and QR share links are synced to PostgreSQL and Supabase Storage.
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 border border-amber-200">
              <CloudOff className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>Local / Offline Mode.</strong> Add{' '}
                <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code className="font-mono">.env</code> and run{' '}
                <code className="font-mono">supabase/schema.sql</code> to enable cloud QR sharing.
              </div>
            </div>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
};
