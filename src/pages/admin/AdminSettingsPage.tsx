import React, { useState } from 'react';
import { CheckCircle2, CloudOff, Palette, Save, Sparkles, Volume2 } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { VIDEO_EFFECTS } from '../../config/effects';
import { useBooth } from '../../context/BoothContext';
import { isSupabaseConfigured } from '../../lib/supabase';
import type {
  AppSettings,
  PhotoResolutionPreset,
  SoundPreset,
  VideoEffectId,
  VideoResolutionPreset,
} from '../../types/photobooth';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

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
      subtitle="Configure camera defaults, countdown & sound, event branding, output resolution, and storage."
    >
      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* General & Camera Defaults */}
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A]">
              General &amp; Camera Defaults
            </h2>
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                label="Default Photo Format"
                value={form.defaultFormat}
                onChange={(v) =>
                  setForm({ ...form, defaultFormat: v as 'image/png' | 'image/jpeg' })
                }
                options={[
                  { value: 'image/png', label: 'PNG (Lossless)' },
                  { value: 'image/jpeg', label: 'JPEG (Compact)' },
                ]}
              />

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                  Admin PIN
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
          </Card>

          {/* Countdown & Sound Settings */}
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
              <Volume2 className="h-4 w-4 text-[#8B5CF6]" /> Countdown &amp; Sound Feedback
            </h2>

            <label className="flex items-center justify-between rounded-2xl border border-[#25243A]/10 bg-[#FAFAFC] px-4 py-3 cursor-pointer">
              <span className="text-sm font-semibold text-[#25243A]">
                Enable Sound Effects
              </span>
              <input
                type="checkbox"
                checked={form.soundEnabled}
                onChange={(e) =>
                  setForm({ ...form, soundEnabled: e.target.checked })
                }
                className="h-4 w-4 accent-[#8B5CF6]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Sound Preset"
                value={form.soundPreset}
                onChange={(v) => setForm({ ...form, soundPreset: v as SoundPreset })}
                options={[
                  { value: 'classic', label: 'Classic Beep' },
                  { value: 'chime', label: 'Soft Chime' },
                  { value: 'pop', label: 'Playful Pop' },
                ]}
              />

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                  Volume ({form.soundVolume}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={form.soundVolume}
                  onChange={(e) =>
                    setForm({ ...form, soundVolume: Number(e.target.value) })
                  }
                  className="w-full accent-[#8B5CF6] mt-2 cursor-pointer"
                />
              </div>
            </div>
          </Card>

          {/* Event Branding Settings */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
                <Palette className="h-4 w-4 text-[#FB7185]" /> Event Branding
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#25243A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.branding.enabled}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      branding: { ...form.branding, enabled: e.target.checked },
                    })
                  }
                  className="h-4 w-4 accent-[#8B5CF6]"
                />
                Enable Branding
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Event Name (e.g., Sarah & Leo)"
                value={form.branding.eventName}
                onChange={(e) =>
                  setForm({
                    ...form,
                    branding: { ...form.branding, eventName: e.target.value },
                  })
                }
                className="rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Organization / Host"
                value={form.branding.organizationName}
                onChange={(e) =>
                  setForm({
                    ...form,
                    branding: { ...form.branding, organizationName: e.target.value },
                  })
                }
                className="rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Event Subtitle"
                value={form.branding.eventSubtitle}
                onChange={(e) =>
                  setForm({
                    ...form,
                    branding: { ...form.branding, eventSubtitle: e.target.value },
                  })
                }
                className="rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
              <input
                type="text"
                placeholder="Tagline (e.g., Forever Starts Today)"
                value={form.branding.tagline}
                onChange={(e) =>
                  setForm({
                    ...form,
                    branding: { ...form.branding, tagline: e.target.value },
                  })
                }
                className="rounded-2xl border border-[#25243A]/12 px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 rounded-2xl border border-dashed border-[#25243A]/15 bg-[#FAFAFC] px-4 py-2 text-xs font-semibold text-[#25243A] cursor-pointer">
                <span>Upload Transparent Logo (PNG/SVG)</span>
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await readFileAsDataUrl(f);
                    setForm({
                      ...form,
                      branding: { ...form.branding, logoDataUrl: dataUrl },
                    });
                  }}
                  className="hidden"
                />
              </label>

              {form.branding.logoDataUrl && (
                <img
                  src={form.branding.logoDataUrl}
                  alt="Brand logo preview"
                  className="h-9 w-auto rounded border border-[#25243A]/10 bg-white p-1"
                />
              )}

              <div className="flex items-center gap-2 text-xs font-semibold text-[#77768A]">
                <span>Brand Color:</span>
                <input
                  type="color"
                  value={form.branding.primaryColor}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      branding: { ...form.branding, primaryColor: e.target.value },
                    })
                  }
                  className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-xs font-semibold text-[#25243A]">
              {(
                [
                  ['applyToPhoto', 'Photo'],
                  ['applyToVideo', 'Video'],
                  ['applyToHybrid', 'Hybrid'],
                  ['applyToSlideshow', 'Slideshow'],
                  ['applyToWelcome', 'Welcome Screen'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.branding[key]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        branding: { ...form.branding, [key]: e.target.checked },
                      })
                    }
                    className="h-3.5 w-3.5 accent-[#8B5CF6]"
                  />
                  {label}
                </label>
              ))}
            </div>
          </Card>

          {/* Output Resolution & Effects Defaults */}
          <Card className="space-y-4">
            <h2 className="text-base font-bold text-[#25243A] flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#8B5CF6]" /> Output Resolution &amp; Video Effects
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select
                label="Photo Resolution"
                value={form.defaultPhotoResolution}
                onChange={(v) =>
                  setForm({
                    ...form,
                    defaultPhotoResolution: v as PhotoResolutionPreset,
                  })
                }
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'high', label: 'High Quality' },
                  { value: 'original', label: 'Original Template' },
                ]}
              />

              <Select
                label="Video Resolution"
                value={form.defaultVideoResolution}
                onChange={(v) =>
                  setForm({
                    ...form,
                    defaultVideoResolution: v as VideoResolutionPreset,
                  })
                }
                options={[
                  { value: '720p', label: '720p HD' },
                  { value: '1080p', label: '1080p Full HD' },
                  { value: 'original', label: 'Original / Best' },
                ]}
              />

              <Select
                label="Default Video Effect"
                value={form.defaultVideoEffect}
                onChange={(v) =>
                  setForm({ ...form, defaultVideoEffect: v as VideoEffectId })
                }
                options={VIDEO_EFFECTS.map((e) => ({ value: e.id, label: e.label }))}
              />
            </div>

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
                className="w-full sm:w-48 rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
          </Card>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            iconLeft={<Save className="h-4 w-4" />}
          >
            Save All Settings
          </Button>
        </div>

        {/* Backend Status Card */}
        <Card className="lg:col-span-4 space-y-3">
          <h2 className="text-base font-bold text-[#25243A]">Backend &amp; Storage</h2>
          {isSupabaseConfigured ? (
            <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>Supabase Connected.</strong> Photos, events, and templates are synced to PostgreSQL and Supabase Storage.
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-amber-900 border border-amber-200">
              <CloudOff className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <strong>Local / IndexedDB Mode.</strong> Custom templates, session history, and media outputs are stored persistently in IndexedDB.
              </div>
            </div>
          )}
        </Card>
      </form>
    </AdminLayout>
  );
};
