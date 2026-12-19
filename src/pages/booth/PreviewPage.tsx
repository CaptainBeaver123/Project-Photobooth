import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  Download,
  QrCode,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import { CUSTOM_BG_SWATCHES } from '../../config/templates';
import { useBooth } from '../../context/BoothContext';
import { savePhotoSession } from '../../services/storage';
import type { DecorationPreset } from '../../types/photobooth';
import { composePhotoboothImage } from '../../utils/canvasComposer';

const DECORATION_OPTIONS: { value: DecorationPreset; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'sparkles', label: 'Sparkles' },
  { value: 'hearts', label: 'Hearts' },
  { value: 'confetti', label: 'Confetti' },
  { value: 'stars', label: 'Stars' },
];

export const PreviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    settings,
    templates,
    selectedTemplate,
    setSelectedTemplateId,
    selectedEvent,
    capturedPhotos,
    customBgColor,
    setCustomBgColor,
    customDecoration,
    setCustomDecoration,
    customCaption,
    setCustomCaption,
    resetSession,
  } = useBooth();

  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>(
    settings.defaultFormat
  );
  const [composedUrl, setComposedUrl] = useState<string>('');
  const [isComposing, setIsComposing] = useState<boolean>(true);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string>('');
  const [uploadedToCloud, setUploadedToCloud] = useState<boolean>(false);

  const compatibleTemplates = templates.filter(
    (t) => t.isActive && t.photoCount <= capturedPhotos.length
  );

  useEffect(() => {
    if (capturedPhotos.length === 0) return;
    let cancelled = false;
    setIsComposing(true);

    composePhotoboothImage({
      template: selectedTemplate,
      photos: capturedPhotos,
      format,
      backgroundColor: customBgColor,
      decorationPreset: customDecoration,
      caption: customCaption,
      eventName: selectedEvent?.name,
      brandName: settings.brandName,
    })
      .then((url) => {
        if (!cancelled) {
          setComposedUrl(url);
          setIsComposing(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsComposing(false);
          showToast('Failed to compose photo strip. Please try again.', 'error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    capturedPhotos,
    customBgColor,
    customCaption,
    customDecoration,
    format,
    selectedEvent?.name,
    selectedTemplate,
    settings.brandName,
    showToast,
  ]);

  if (capturedPhotos.length === 0) {
    return (
      <PastelBackdrop>
        <Navbar brandName={settings.brandName} />
        <main className="mx-auto flex flex-1 flex-col items-center justify-center px-4 text-center">
          <Card className="max-w-md">
            <h1 className="text-xl font-bold text-[#25243A]">No Photos Yet</h1>
            <p className="mt-2 text-sm text-[#77768A]">
              Take a few poses first to generate your custom photobooth strip.
            </p>
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => navigate('/booth/capture')}
              iconLeft={<Camera className="h-4 w-4" />}
            >
              Go to Camera Capture
            </Button>
          </Card>
        </main>
      </PastelBackdrop>
    );
  }

  const handleDownload = () => {
    if (!composedUrl) return;
    const ext = format === 'image/jpeg' ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.href = composedUrl;
    link.download = `photobooth-andra-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Photo downloaded!', 'success');
  };

  const handleGenerateQr = async () => {
    if (!composedUrl) return;
    setQrModalOpen(true);
    setIsSharing(true);

    try {
      const { record, uploadedToCloud: cloudOk } = await savePhotoSession({
        eventId: selectedEvent?.id || null,
        eventName: selectedEvent?.name || null,
        templateId: selectedTemplate.id,
        templateName: selectedTemplate.name,
        imageDataUrl: composedUrl,
        fileType: format,
        caption: customCaption,
        retentionDays: settings.retentionDays,
      });

      const fullUrl = `${window.location.origin}/share/${record.sharingToken}`;
      setShareUrl(fullUrl);
      setUploadedToCloud(cloudOk);
    } catch {
      showToast('Could not generate share link. You can still download locally.', 'error');
      setQrModalOpen(false);
    } finally {
      setIsSharing(false);
    }
  };

  const handleStartNewSession = () => {
    resetSession();
    navigate('/booth');
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Step 4 of 4 · Final Preview
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Your Photo Strip is Ready!
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              onClick={() => navigate('/booth/capture')}
              iconLeft={<RotateCcw className="h-4 w-4" />}
            >
              Retake Photos
            </Button>
            <Button
              variant="ghost"
              size="md"
              onClick={handleStartNewSession}
              iconLeft={<RefreshCw className="h-4 w-4" />}
            >
              New Session
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Composed Photo Preview */}
          <Card className="lg:col-span-7 flex items-center justify-center bg-white/75 min-h-[420px]">
            {isComposing ? (
              <LoadingSpinner label="Composing high-resolution photo..." />
            ) : (
              <img
                src={composedUrl}
                alt="Final composed photobooth strip"
                className="max-h-[68vh] w-auto rounded-2xl shadow-[0_18px_45px_-12px_rgba(37,36,58,0.28)] border border-[#25243A]/10"
              />
            )}
          </Card>

          {/* Simple Editing & Export Controls */}
          <Card className="lg:col-span-5 flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-bold text-[#25243A]">
                Customize &amp; Share
              </h2>
              <p className="text-xs text-[#77768A]">
                Make quick adjustments before downloading or scanning your QR code.
              </p>
            </div>

            {/* Switch Template */}
            {compatibleTemplates.length > 1 && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                  Layout Template
                </label>
                <div className="flex flex-wrap gap-2">
                  {compatibleTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        tpl.id === selectedTemplate.id
                          ? 'bg-[#25243A] text-white'
                          : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10 hover:text-[#25243A]'
                      }`}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Background Color Swatches */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                Frame Background
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                {CUSTOM_BG_SWATCHES.map((swatch) => {
                  const active =
                    (customBgColor || selectedTemplate.backgroundColor).toLowerCase() ===
                    swatch.value.toLowerCase();
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.label}
                      onClick={() => setCustomBgColor(swatch.value)}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform cursor-pointer ${
                        active
                          ? 'scale-110 border-[#8B5CF6] ring-2 ring-[#8B5CF6]/30'
                          : 'border-[#25243A]/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.value }}
                    >
                      {active && (
                        <Check
                          className={`h-4 w-4 ${
                            swatch.value === '#25243A' ? 'text-white' : 'text-[#25243A]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Decorative Elements */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                Decorations
              </label>
              <div className="flex flex-wrap gap-2">
                {DECORATION_OPTIONS.map((opt) => {
                  const current = customDecoration ?? selectedTemplate.decorationPreset;
                  const active = current === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCustomDecoration(opt.value)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#EDE9FE] text-[#6D28D9] border border-[#8B5CF6]/40'
                          : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Caption */}
            {selectedTemplate.supportsCaption && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1.5">
                  Short Caption (Optional)
                </label>
                <input
                  type="text"
                  maxLength={36}
                  value={customCaption}
                  onChange={(e) => setCustomCaption(e.target.value)}
                  placeholder={selectedEvent?.name || selectedTemplate.footerLabel}
                  className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm text-[#25243A] placeholder:text-[#77768A]/60 focus:border-[#8B5CF6] focus:outline-none focus:ring-2 focus:ring-[#8B5CF6]/20"
                />
              </div>
            )}

            {/* Format */}
            <div className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-4 py-2.5 border border-[#25243A]/8">
              <span className="text-xs font-semibold text-[#77768A]">Export Format</span>
              <div className="inline-flex rounded-full bg-white p-0.5 border border-[#25243A]/10">
                {(['image/png', 'image/jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                      format === fmt
                        ? 'bg-[#25243A] text-white'
                        : 'text-[#77768A]'
                    }`}
                  >
                    {fmt === 'image/png' ? 'PNG' : 'JPEG'}
                  </button>
                ))}
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-col gap-3 pt-1">
              <Button
                variant="primary"
                size="lg"
                disabled={isComposing || !composedUrl}
                onClick={handleDownload}
                iconLeft={<Download className="h-4 w-4" />}
                className="w-full"
              >
                Download Photo ({format === 'image/png' ? 'PNG' : 'JPEG'})
              </Button>

              {settings.enableQrSharing && (
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={isComposing || !composedUrl}
                  onClick={handleGenerateQr}
                  iconLeft={<QrCode className="h-4 w-4" />}
                  className="w-full"
                >
                  Share via QR Code
                </Button>
              )}
            </div>
          </Card>
        </div>
      </main>

      {/* QR Code Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Scan to Download Your Photo"
        subtitle="Point your smartphone camera at the QR code below."
        maxWidthClass="max-w-md"
      >
        {isSharing ? (
          <LoadingSpinner label="Creating your secure share link..." />
        ) : (
          <div className="flex flex-col items-center text-center gap-4">
            <div className="rounded-3xl bg-white p-5 shadow-md border border-[#25243A]/10">
              <QRCodeSVG
                value={shareUrl || window.location.href}
                size={210}
                level="M"
                fgColor="#25243A"
              />
            </div>

            {!uploadedToCloud && (
              <p className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 border border-amber-200">
                Cloud storage (Supabase) is not configured yet—this link works on this device. Use <strong>Download Photo</strong> below for instant offline saving.
              </p>
            )}

            <div className="w-full rounded-2xl bg-[#FAFAFC] px-3 py-2 text-xs text-[#77768A] break-all border border-[#25243A]/8">
              {shareUrl}
            </div>

            <div className="flex w-full gap-2.5">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleDownload}
                iconLeft={<Download className="h-4 w-4" />}
              >
                Download
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => setQrModalOpen(false)}
              >
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PastelBackdrop>
  );
};
