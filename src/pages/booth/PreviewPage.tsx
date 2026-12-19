import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  QrCode,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Video,
  X,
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
import { HybridPreviewStage } from '../../components/booth/HybridPreviewStage';
import { SlideshowPanel } from '../../components/booth/SlideshowPanel';
import { CUSTOM_BG_SWATCHES } from '../../config/templates';
import { useBooth } from '../../context/BoothContext';
import { savePhotoSession } from '../../services/storage';
import type { DecorationPreset } from '../../types/photobooth';
import { composePhotoboothImage } from '../../utils/canvasComposer';
import { composeHybridVideo } from '../../utils/videoComposer';
import { getVideoExtension } from '../../utils/videoRecorder';

type ResultTab = 'photo' | 'hybrid' | 'slideshow';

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
    captureSlots,
    capturedPhotos,
    setSlotOutputType,
    customBgColor,
    setCustomBgColor,
    customDecoration,
    setCustomDecoration,
    customCaption,
    setCustomCaption,
    resetSession,
  } = useBooth();

  const hasVideos = captureSlots.some((s) => Boolean(s.video));
  const hasPhotos = capturedPhotos.length > 0;

  const [activeTab, setActiveTab] = useState<ResultTab>(() =>
    hasVideos && !hasPhotos ? 'hybrid' : hasVideos ? 'hybrid' : 'photo'
  );

  // Photo Result state
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>(
    settings.defaultFormat
  );
  const [composedUrl, setComposedUrl] = useState<string>('');
  const [isComposing, setIsComposing] = useState<boolean>(false);

  // Hybrid / Video Result state
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<{
    blob: Blob;
    url: string;
    mimeType: string;
  } | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  // QR Sharing state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string>('');
  const [uploadedToCloud, setUploadedToCloud] = useState<boolean>(false);

  const compatibleTemplates = templates.filter(
    (t) => t.isActive && t.photoCount <= Math.max(captureSlots.length, capturedPhotos.length)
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
          showToast('Failed to compose photo strip.', 'error');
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

  if (captureSlots.length === 0) {
    return (
      <PastelBackdrop>
        <Navbar brandName={settings.brandName} />
        <main className="mx-auto flex flex-1 flex-col items-center justify-center px-4 text-center">
          <Card className="max-w-md">
            <h1 className="text-xl font-bold text-[#25243A]">No Captures Yet</h1>
            <p className="mt-2 text-sm text-[#77768A]">
              Capture photos or video clips first to open the Media Result Center.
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

  const handleDownloadPhoto = () => {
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

  const handleExportVideo = async () => {
    if (exportedVideo?.url) URL.revokeObjectURL(exportedVideo.url);
    setExportedVideo(null);
    setIsExportingVideo(true);
    setExportProgress(0);

    const controller = new AbortController();
    videoAbortRef.current = controller;

    try {
      const res = await composeHybridVideo({
        template: selectedTemplate,
        slots: captureSlots,
        backgroundColor: customBgColor,
        decorationPreset: customDecoration,
        caption: customCaption,
        eventName: selectedEvent?.name,
        brandName: settings.brandName,
        onProgress: setExportProgress,
        signal: controller.signal,
      });
      setExportedVideo({ blob: res.blob, url: res.url, mimeType: res.mimeType });
      showToast('Animated video composition ready!', 'success');
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') {
        showToast('Could not render composed video.', 'error');
      }
    } finally {
      setIsExportingVideo(false);
      videoAbortRef.current = null;
    }
  };

  const handleDownloadExportedVideo = () => {
    if (!exportedVideo) return;
    const ext = getVideoExtension(exportedVideo.mimeType);
    const link = document.createElement('a');
    link.href = exportedVideo.url;
    link.download = `photobooth-andra-video-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const shareMedia = async (params: {
    imageDataUrl?: string;
    mediaBlob?: Blob;
    mediaType: 'image' | 'video';
    fileType: string;
  }) => {
    setQrModalOpen(true);
    setIsSharing(true);

    try {
      const { record, uploadedToCloud: cloudOk } = await savePhotoSession({
        eventId: selectedEvent?.id || null,
        eventName: selectedEvent?.name || null,
        templateId: selectedTemplate.id,
        templateName: selectedTemplate.name,
        imageDataUrl: params.imageDataUrl,
        mediaBlob: params.mediaBlob,
        mediaType: params.mediaType,
        fileType: params.fileType,
        caption: customCaption,
        retentionDays: settings.retentionDays,
      });

      setShareUrl(`${window.location.origin}/share/${record.sharingToken}`);
      setUploadedToCloud(cloudOk);
    } catch {
      showToast('Could not generate share link. Please download locally.', 'error');
      setQrModalOpen(false);
    } finally {
      setIsSharing(false);
    }
  };

  const handleStartNewSession = () => {
    if (exportedVideo?.url) URL.revokeObjectURL(exportedVideo.url);
    resetSession();
    navigate('/booth');
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-8">
        {/* Header + Segmented Result Mode Switcher */}
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Step 4 of 4 · Media Result Center
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Your Memories Are Ready!
            </h1>
          </div>

          {/* Segmented Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-white/95 p-1.5 shadow-sm border border-[#25243A]/10">
            <button
              type="button"
              onClick={() => setActiveTab('photo')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'photo'
                  ? 'bg-[#25243A] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              PHOTO RESULT
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('hybrid')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'hybrid'
                  ? 'bg-gradient-to-r from-[#FB7185] to-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              VIDEO / HYBRID
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('slideshow')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'slideshow'
                  ? 'bg-[#25243A] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              SLIDESHOW
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/booth/capture')}
              iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Retake
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleStartNewSession}
              iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
            >
              New Session
            </Button>
          </div>
        </div>

        {/* TAB 1: PHOTO RESULT */}
        {activeTab === 'photo' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 flex items-center justify-center bg-white/75 min-h-[420px]">
              {!hasPhotos ? (
                <div className="text-center max-w-sm py-10">
                  <p className="text-sm text-[#77768A]">
                    No still photos were captured in this session. Switch to{' '}
                    <strong>VIDEO / HYBRID</strong> to view and export your video clips.
                  </p>
                </div>
              ) : isComposing ? (
                <LoadingSpinner label="Composing high-resolution photo..." />
              ) : (
                <img
                  src={composedUrl}
                  alt="Final composed photobooth strip"
                  className="max-h-[68vh] w-auto rounded-2xl shadow-[0_18px_45px_-12px_rgba(37,36,58,0.28)] border border-[#25243A]/10"
                />
              )}
            </Card>

            <Card className="lg:col-span-5 flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-bold text-[#25243A]">
                  Photo Customization
                </h2>
                <p className="text-xs text-[#77768A]">
                  Adjust layout, background, decorations, and export format.
                </p>
              </div>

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
                    className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2.5 text-sm text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-4 py-2.5 border border-[#25243A]/8">
                <span className="text-xs font-semibold text-[#77768A]">Export Format</span>
                <div className="inline-flex rounded-full bg-white p-0.5 border border-[#25243A]/10">
                  {(['image/png', 'image/jpeg'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormat(fmt)}
                      className={`rounded-full px-3 py-1 text-xs font-bold cursor-pointer ${
                        format === fmt ? 'bg-[#25243A] text-white' : 'text-[#77768A]'
                      }`}
                    >
                      {fmt === 'image/png' ? 'PNG' : 'JPEG'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-3 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!hasPhotos || isComposing || !composedUrl}
                  onClick={handleDownloadPhoto}
                  iconLeft={<Download className="h-4 w-4" />}
                  className="w-full"
                >
                  Download Photo ({format === 'image/png' ? 'PNG' : 'JPEG'})
                </Button>

                {settings.enableQrSharing && (
                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={!hasPhotos || isComposing || !composedUrl}
                    onClick={() =>
                      shareMedia({
                        imageDataUrl: composedUrl,
                        mediaType: 'image',
                        fileType: format,
                      })
                    }
                    iconLeft={<QrCode className="h-4 w-4" />}
                    className="w-full"
                  >
                    Share Photo via QR Code
                  </Button>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* TAB 2: VIDEO / HYBRID RESULT */}
        {activeTab === 'hybrid' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 flex flex-col items-center justify-center bg-white/75 min-h-[460px]">
              {exportedVideo ? (
                <div className="flex flex-col items-center gap-4 w-full">
                  <Badge variant="mint">Rendered Composed Video</Badge>
                  <video
                    src={exportedVideo.url}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="max-h-[60vh] w-auto rounded-2xl shadow-xl border border-[#25243A]/10"
                  />
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={handleDownloadExportedVideo}
                      iconLeft={<Download className="h-4 w-4" />}
                    >
                      Download Video (.{getVideoExtension(exportedVideo.mimeType).toUpperCase()})
                    </Button>
                    {settings.enableQrSharing && (
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() =>
                          shareMedia({
                            mediaBlob: exportedVideo.blob,
                            mediaType: 'video',
                            fileType: exportedVideo.mimeType,
                          })
                        }
                        iconLeft={<QrCode className="h-4 w-4" />}
                      >
                        Share Video via QR
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => {
                        URL.revokeObjectURL(exportedVideo.url);
                        setExportedVideo(null);
                      }}
                    >
                      Back to Live Mixer
                    </Button>
                  </div>
                </div>
              ) : (
                <HybridPreviewStage
                  template={selectedTemplate}
                  slots={captureSlots}
                  backgroundColor={customBgColor}
                  caption={customCaption}
                  eventName={selectedEvent?.name}
                  brandName={settings.brandName}
                />
              )}
            </Card>

            <Card className="lg:col-span-5 flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-bold text-[#25243A]">
                  Mix Photo &amp; Video Slots
                </h2>
                <p className="text-xs text-[#77768A]">
                  Choose whether each slot displays its still photo or animated video clip, then export one composed video.
                </p>
              </div>

              {/* Per-Slot Photo/Video Switcher */}
              <div className="space-y-2.5">
                {selectedTemplate.slots.map((_, idx) => {
                  const slot = captureSlots[idx];
                  if (!slot) return null;
                  const canPhoto = Boolean(slot.photo);
                  const canVideo = Boolean(slot.video);
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-4 py-2.5 border border-[#25243A]/8"
                    >
                      <div className="flex items-center gap-3">
                        {slot.photo ? (
                          <img
                            src={slot.photo.url}
                            alt={`Slot ${idx + 1}`}
                            className="h-10 w-10 rounded-lg object-cover border border-[#25243A]/10"
                          />
                        ) : (
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EDE9FE] text-[#8B5CF6]">
                            <Video className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <div className="text-xs font-bold text-[#25243A]">
                            Slot #{idx + 1}
                          </div>
                          <div className="text-[11px] text-[#77768A]">
                            {slot.selectedType === 'video' ? 'Playing Video' : 'Showing Photo'}
                          </div>
                        </div>
                      </div>

                      <div className="inline-flex rounded-full bg-white p-0.5 border border-[#25243A]/10">
                        <button
                          type="button"
                          disabled={!canPhoto}
                          onClick={() => setSlotOutputType(idx, 'photo')}
                          className={`rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer disabled:opacity-35 ${
                            slot.selectedType === 'photo'
                              ? 'bg-[#25243A] text-white'
                              : 'text-[#77768A]'
                          }`}
                        >
                          Photo
                        </button>
                        <button
                          type="button"
                          disabled={!canVideo}
                          onClick={() => setSlotOutputType(idx, 'video')}
                          className={`rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer disabled:opacity-35 ${
                            slot.selectedType === 'video'
                              ? 'bg-[#FB7185] text-white'
                              : 'text-[#77768A]'
                          }`}
                        >
                          Video
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Export Composed Video */}
              <div className="pt-2 space-y-3">
                {isExportingVideo ? (
                  <div className="rounded-2xl bg-[#EDE9FE]/50 p-4 text-center space-y-2.5 border border-[#8B5CF6]/20">
                    <div className="text-sm font-bold text-[#25243A]">
                      Rendering Composed Video... {exportProgress}%
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full bg-gradient-to-r from-[#FB7185] to-[#8B5CF6] transition-all duration-200"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => videoAbortRef.current?.abort()}
                      iconLeft={<X className="h-3.5 w-3.5" />}
                    >
                      Cancel Export
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleExportVideo}
                    iconLeft={<Video className="h-4 w-4" />}
                    className="w-full"
                  >
                    {exportedVideo ? 'Re-Render Composed Video' : 'Export Composed Video'}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* TAB 3: SLIDESHOW GENERATOR */}
        {activeTab === 'slideshow' && (
          <SlideshowPanel
            slots={captureSlots}
            brandName={settings.brandName}
            defaultCaption={customCaption || selectedEvent?.name || ''}
            onShareVideo={
              settings.enableQrSharing
                ? (blob, mimeType) =>
                    shareMedia({
                      mediaBlob: blob,
                      mediaType: 'video',
                      fileType: mimeType,
                    })
                : undefined
            }
          />
        )}
      </main>

      {/* QR Code Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Scan to Open & Download"
        subtitle="Point your smartphone camera at the QR code below."
        maxWidthClass="max-w-md"
      >
        {isSharing ? (
          <LoadingSpinner label="Uploading & creating secure share link..." />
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
                Cloud storage (Supabase) is not configured yet—this link works on this device. Use the <strong>Download</strong> button for offline saving.
              </p>
            )}

            <div className="w-full rounded-2xl bg-[#FAFAFC] px-3 py-2 text-xs text-[#77768A] break-all border border-[#25243A]/8">
              {shareUrl}
            </div>

            <Button
              variant="primary"
              className="w-full"
              onClick={() => setQrModalOpen(false)}
            >
              Done
            </Button>
          </div>
        )}
      </Modal>
    </PastelBackdrop>
  );
};
