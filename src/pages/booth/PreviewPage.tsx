import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  Check,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Printer,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { useToast } from '../../components/ui/Toast';
import { HybridPreviewStage } from '../../components/booth/HybridPreviewStage';
import { SlideshowPanel } from '../../components/booth/SlideshowPanel';
import { CUSTOM_BG_SWATCHES } from '../../config/templates';
import { VIDEO_EFFECTS } from '../../config/effects';
import { useBooth } from '../../context/BoothContext';
import { savePhotoSession, upsertSessionHistory } from '../../services/storage';
import type {
  CaptureSlotMedia,
  DecorationPreset,
  PhotoResolutionPreset,
  VideoEffectId,
  VideoResolutionPreset,
} from '../../types/photobooth';
import { composePhotoboothImage } from '../../utils/canvasComposer';
import {
  composeHybridVideo,
  type VideoMusicPreset,
} from '../../utils/videoComposer';
import { getVideoExtension } from '../../utils/videoRecorder';
import {
  generatePrintReadyImage,
  triggerBrowserPrint,
  type PrintSizeId,
} from '../../utils/printHelper';
import {
  downloadIndividualPhotosZip,
  downloadSessionAllZip,
} from '../../utils/sessionZipExport';

type ResultTab = 'photo' | 'video' | 'hybrid' | 'slideshow';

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
    activeSessionId,
    captureProcedure,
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

  const hasPhotos = capturedPhotos.length > 0;
  const hasVideos = captureSlots.some((s) => Boolean(s.video));

  const [activeTab, setActiveTab] = useState<ResultTab>('photo');

  // Photo Result state
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>(
    settings.defaultFormat
  );
  const [photoResolution, setPhotoResolution] = useState<PhotoResolutionPreset>(
    settings.defaultPhotoResolution || 'original'
  );
  const [composedUrl, setComposedUrl] = useState<string>('');
  const [isComposing, setIsComposing] = useState<boolean>(false);

  // Print Modal state
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printSize, setPrintSize] = useState<PrintSizeId>('4x6');
  const [printUrl, setPrintUrl] = useState<string>('');
  const [preparingPrint, setPreparingPrint] = useState(false);

  // Optional Download All (ZIP) state
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState(0);
  const [zipStage, setZipStage] = useState('');
  const [zipError, setZipError] = useState('');

  // Video & Hybrid Export state
  const [videoEffect, setVideoEffect] = useState<VideoEffectId>(
    settings.defaultVideoEffect || 'none'
  );
  const [videoResolution, setVideoResolution] = useState<VideoResolutionPreset>(
    settings.defaultVideoResolution || '1080p'
  );
  const [musicPreset, setMusicPreset] = useState<VideoMusicPreset>(
    settings.customMusicUrl ? 'custom' : 'none'
  );
  const [musicVolume, setMusicVolume] = useState<number>(60);
  const [localMusicUrl, setLocalMusicUrl] = useState<string | undefined>(
    settings.customMusicUrl
  );

  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<{
    blob: Blob;
    url: string;
    mimeType: string;
    sourceTab: 'video' | 'hybrid';
  } | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const autoRenderTriggeredRef = useRef<string>('');
  const [autoVideoStatus, setAutoVideoStatus] = useState<
    'idle' | 'preparing' | 'rendering' | 'finalizing' | 'ready' | 'failed'
  >('idle');
  const [autoVideoError, setAutoVideoError] = useState('');

  const [, setGeneratedOutputs] = useState<
    ('photo' | 'video' | 'hybrid' | 'slideshow' | 'print')[]
  >([]);

  const recordOutputExport = (
    outputType: 'photo' | 'video' | 'hybrid' | 'slideshow' | 'print'
  ) => {
    setGeneratedOutputs((prev) => {
      const next = prev.includes(outputType) ? prev : [...prev, outputType];
      upsertSessionHistory({
        sessionId: activeSessionId,
        createdAt: new Date().toISOString(),
        templateId: selectedTemplate.id,
        templateName: selectedTemplate.name,
        captureProcedure,
        completedSlots: captureSlots.length,
        generatedOutputs: next,
        exportStatus: 'exported',
      });
      return next;
    });
  };

  const compatibleTemplates = templates.filter(
    (t) =>
      t.isActive &&
      t.photoCount <= Math.max(captureSlots.length, capturedPhotos.length)
  );

  const allVideoSlots: CaptureSlotMedia[] = useMemo(
    () =>
      captureSlots.map((s) => ({
        ...s,
        selectedType: s.video ? 'video' : 'photo',
      })),
    [captureSlots]
  );

  useEffect(() => {
    if (capturedPhotos.length === 0) return;
    let cancelled = false;
    setIsComposing(true);

    const activeBranding =
      settings.branding?.enabled && settings.branding.applyToPhoto
        ? settings.branding
        : null;

    composePhotoboothImage({
      template: selectedTemplate,
      photos: capturedPhotos,
      format,
      resolution: photoResolution,
      backgroundColor: customBgColor,
      decorationPreset: customDecoration,
      caption: customCaption,
      eventName: selectedEvent?.name,
      brandName: settings.brandName,
      branding: activeBranding,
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
    photoResolution,
    selectedEvent?.name,
    selectedTemplate,
    settings.brandName,
    settings.branding,
    showToast,
  ]);

  useEffect(() => {
    if (!printModalOpen || !composedUrl) return;
    let cancelled = false;
    setPreparingPrint(true);
    generatePrintReadyImage(composedUrl, printSize)
      .then((url) => {
        if (!cancelled) {
          setPrintUrl(url);
          setPreparingPrint(false);
        }
      })
      .catch(() => {
        if (!cancelled) setPreparingPrint(false);
      });
    return () => {
      cancelled = true;
    };
  }, [composedUrl, printModalOpen, printSize]);

  // Automatic Video Rendering & Saving once per session after capture completes
  useEffect(() => {
    if (captureSlots.length === 0) return;
    if (autoRenderTriggeredRef.current === activeSessionId) return;
    if (exportedVideo || isExportingVideo) return;

    autoRenderTriggeredRef.current = activeSessionId;
    const controller = new AbortController();
    videoAbortRef.current = controller;
    setAutoVideoError('');
    setAutoVideoStatus('preparing');
    setIsExportingVideo(true);
    setExportProgress(0);

    const targetSlots = hasVideos ? allVideoSlots : captureSlots;
    const sourceTab: 'video' | 'hybrid' = hasVideos ? 'video' : 'hybrid';
    const useBranding =
      settings.branding?.enabled &&
      (sourceTab === 'video'
        ? settings.branding.applyToVideo
        : settings.branding.applyToHybrid)
        ? settings.branding
        : null;

    setAutoVideoStatus('rendering');
    composeHybridVideo({
      template: selectedTemplate,
      slots: targetSlots,
      backgroundColor: customBgColor,
      decorationPreset: customDecoration,
      caption: customCaption,
      eventName: selectedEvent?.name,
      brandName: settings.brandName,
      branding: useBranding,
      effectId: videoEffect,
      resolution: videoResolution,
      musicPreset,
      customMusicUrl: localMusicUrl,
      musicVolume,
      onProgress: (p) => {
        setExportProgress(p);
        if (p >= 95) setAutoVideoStatus('finalizing');
      },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        setAutoVideoStatus('finalizing');
        setExportedVideo({
          blob: res.blob,
          url: res.url,
          mimeType: res.mimeType,
          sourceTab,
        });
        await savePhotoSession({
          eventId: selectedEvent?.id || null,
          eventName: selectedEvent?.name || null,
          templateId: selectedTemplate.id,
          templateName: selectedTemplate.name,
          mediaBlob: res.blob,
          mediaType: 'video',
          fileType: res.mimeType,
          caption: customCaption,
          retentionDays: settings.retentionDays,
        }).catch(() => {});
        recordOutputExport(sourceTab);
        setAutoVideoStatus('ready');
      })
      .catch((err) => {
        if ((err as DOMException)?.name === 'AbortError') return;
        const msg = err instanceof Error ? err.message : 'Video rendering failed.';
        setAutoVideoError(msg);
        setAutoVideoStatus('failed');
      })
      .finally(() => {
        setIsExportingVideo(false);
        videoAbortRef.current = null;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionId, captureSlots.length]);

  if (captureSlots.length === 0) {
    return (
      <PastelBackdrop>
        <Navbar brandName={settings.brandName} />
        <main className="mx-auto flex flex-1 flex-col items-center justify-center px-4 text-center">
          <Card className="max-w-md">
            <h1 className="text-xl font-bold text-[#25243A]">No Captures Yet</h1>
            <p className="mt-2 text-sm text-[#77768A]">
              Complete a photobooth capture session first to generate your Photo, Video, Hybrid, or Slideshow output.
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

  const handleDownloadPhoto = async () => {
    if (!composedUrl) return;
    const ext = format === 'image/jpeg' ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.href = composedUrl;
    link.download = `photobooth-andra-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    await savePhotoSession({
      eventId: selectedEvent?.id || null,
      eventName: selectedEvent?.name || null,
      templateId: selectedTemplate.id,
      templateName: selectedTemplate.name,
      imageDataUrl: composedUrl,
      mediaType: 'image',
      fileType: format,
      caption: customCaption,
      retentionDays: settings.retentionDays,
    }).catch(() => {});

    recordOutputExport('photo');
    showToast('Photo downloaded!', 'success');
  };

  const handleExportVideo = async (sourceTab: 'video' | 'hybrid') => {
    if (exportedVideo?.url) URL.revokeObjectURL(exportedVideo.url);
    setExportedVideo(null);
    setIsExportingVideo(true);
    setExportProgress(0);

    const controller = new AbortController();
    videoAbortRef.current = controller;

    const targetSlots = sourceTab === 'video' ? allVideoSlots : captureSlots;
    const useBranding =
      settings.branding?.enabled &&
      (sourceTab === 'video'
        ? settings.branding.applyToVideo
        : settings.branding.applyToHybrid)
        ? settings.branding
        : null;

    try {
      const res = await composeHybridVideo({
        template: selectedTemplate,
        slots: targetSlots,
        backgroundColor: customBgColor,
        decorationPreset: customDecoration,
        caption: customCaption,
        eventName: selectedEvent?.name,
        brandName: settings.brandName,
        branding: useBranding,
        effectId: videoEffect,
        resolution: videoResolution,
        musicPreset,
        customMusicUrl: localMusicUrl,
        musicVolume,
        onProgress: setExportProgress,
        signal: controller.signal,
      });
      setExportedVideo({
        blob: res.blob,
        url: res.url,
        mimeType: res.mimeType,
        sourceTab,
      });
      recordOutputExport(sourceTab);
      showToast('Composed video ready!', 'success');
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') {
        const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
        showToast(`Could not render composed video.${detail}`, 'error');
      }
    } finally {
      setIsExportingVideo(false);
      videoAbortRef.current = null;
    }
  };

  const handleDownloadExportedVideo = async () => {
    if (!exportedVideo) return;
    const ext = getVideoExtension(exportedVideo.mimeType);
    const link = document.createElement('a');
    link.href = exportedVideo.url;
    link.download = `photobooth-andra-${exportedVideo.sourceTab}-${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    await savePhotoSession({
      eventId: selectedEvent?.id || null,
      eventName: selectedEvent?.name || null,
      templateId: selectedTemplate.id,
      templateName: selectedTemplate.name,
      mediaBlob: exportedVideo.blob,
      mediaType: 'video',
      fileType: exportedVideo.mimeType,
      caption: customCaption,
      retentionDays: settings.retentionDays,
    }).catch(() => {});
  };

  const handleDownloadAll = async () => {
    if (isZipping) return;
    setZipError('');
    setZipProgress(0);
    setZipStage('Preparing session assets...');
    setIsZipping(true);
    try {
      const result = await downloadSessionAllZip(
        {
          sessionId: activeSessionId,
          template: selectedTemplate,
          captureProcedure,
          selectedOutputType: activeTab,
          slots: captureSlots,
          composedPhotoUrl: composedUrl || undefined,
          composedPhotoFormat: format,
          exportedVideo,
        },
        (percent, stage) => {
          setZipProgress(percent);
          setZipStage(stage);
        }
      );
      showToast(`Downloaded ${result.filename} (${result.fileCount} files)!`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create ZIP archive.';
      setZipError(msg);
      showToast(msg, 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const handleDownloadIndividualPhotos = async () => {
    if (isZipping) return;
    setZipError('');
    setZipProgress(0);
    setZipStage('Packing individual photos...');
    setIsZipping(true);
    try {
      const count = await downloadIndividualPhotosZip(
        activeSessionId,
        captureSlots,
        (percent) => setZipProgress(percent)
      );
      showToast(`Downloaded ${count} individual photos!`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to download photos.';
      setZipError(msg);
      showToast(msg, 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const applyHybridPreset = (preset: 'alternating' | 'all-video' | 'all-photo') => {
    captureSlots.forEach((slot, idx) => {
      if (preset === 'all-video' && slot.video) {
        setSlotOutputType(idx, 'video');
      } else if (preset === 'all-photo' && slot.photo) {
        setSlotOutputType(idx, 'photo');
      } else if (preset === 'alternating') {
        const wantVideo = idx % 2 === 1 && Boolean(slot.video);
        setSlotOutputType(idx, wantVideo ? 'video' : 'photo');
      }
    });
  };

  const handleStartNewSession = () => {
    if (exportedVideo?.url) URL.revokeObjectURL(exportedVideo.url);
    resetSession();
    navigate('/booth');
  };

  const activeExportMatchesTab =
    exportedVideo && exportedVideo.sourceTab === activeTab;

  const estimatedVideoMb =
    videoResolution === '720p' ? '~1.6 MB' : videoResolution === '1080p' ? '~2.8 MB' : '~3.5 MB';

  const renderVideoEffectsAndMusicControls = () => (
    <div className="space-y-4 pt-2 border-t border-[#25243A]/8">
      {/* Video Effects */}
      <div>
        <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
          <Wand2 className="h-3.5 w-3.5 text-[#8B5CF6]" /> Video Effect &amp; Filter
        </label>
        <div className="flex flex-wrap gap-1.5">
          {VIDEO_EFFECTS.map((eff) => (
            <button
              key={eff.id}
              type="button"
              onClick={() => setVideoEffect(eff.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                videoEffect === eff.id
                  ? 'bg-[#25243A] text-white'
                  : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10 hover:text-[#25243A]'
              }`}
            >
              {eff.label}
            </button>
          ))}
        </div>
      </div>

      {/* Video Resolution & Background Music */}
      <div className="grid grid-cols-2 gap-3">
        <Select
          label={`Video Quality (${estimatedVideoMb})`}
          value={videoResolution}
          onChange={(v) => setVideoResolution(v as VideoResolutionPreset)}
          options={[
            { value: '720p', label: '720p HD' },
            { value: '1080p', label: '1080p Full HD' },
            { value: 'original', label: 'Original / Best' },
          ]}
        />

        <Select
          label="Background Music"
          value={musicPreset}
          onChange={(v) => setMusicPreset(v as VideoMusicPreset)}
          options={[
            { value: 'none', label: 'No Music' },
            { value: 'ambient', label: 'Soft Ambient' },
            { value: 'upbeat', label: 'Upbeat Party' },
            ...(localMusicUrl ? [{ value: 'custom', label: 'Custom Audio' }] : []),
          ]}
        />
      </div>

      {musicPreset !== 'none' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#FAFAFC] px-3.5 py-2 border border-[#25243A]/8">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#77768A]">
            <Music className="h-3.5 w-3.5 text-[#FB7185]" /> Music Volume
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={musicVolume}
            onChange={(e) => setMusicVolume(Number(e.target.value))}
            className="w-32 accent-[#8B5CF6] cursor-pointer"
          />
          <span className="text-xs font-bold text-[#25243A] w-8 text-right">
            {musicVolume}%
          </span>
        </div>
      )}

      <label className="flex items-center justify-center rounded-2xl border border-dashed border-[#25243A]/15 bg-[#FAFAFC] px-3 py-2 text-xs font-semibold text-[#77768A] hover:border-[#8B5CF6]/50 cursor-pointer">
        <span>Upload Custom Music Track (Optional)</span>
        <input
          type="file"
          accept="audio/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setLocalMusicUrl(URL.createObjectURL(f));
            setMusicPreset('custom');
          }}
          className="hidden"
        />
      </label>
    </div>
  );

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-8">
        {/* Header + 4 Output Choice Tabs */}
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <Badge variant="lavender" className="mb-2">
              <Sparkles className="h-3.5 w-3.5" /> Final Output Preview
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Choose Output Format
            </h1>
          </div>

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
              PHOTO
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'video'
                  ? 'bg-[#FB7185] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              VIDEO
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
              HYBRID
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('slideshow')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'slideshow'
                  ? 'bg-[#8B5CF6] text-white shadow-xs'
                  : 'text-[#77768A] hover:text-[#25243A]'
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              CREATE PHOTO SLIDESHOW
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/booth/review')}
              iconLeft={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Session Review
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

        {/* OPTION A: PHOTO */}
        {activeTab === 'photo' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 flex items-center justify-center bg-white/75 min-h-[420px]">
              {!hasPhotos ? (
                <p className="text-sm text-[#77768A]">
                  No still photos available in this session.
                </p>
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
                  Photo Result Customization
                </h2>
                <p className="text-xs text-[#77768A]">
                  Switch templates, customize colors, or export/print.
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

              <div className="grid grid-cols-2 gap-3">
                <Select
                  label="Export Format"
                  value={format}
                  onChange={(v) => setFormat(v as 'image/png' | 'image/jpeg')}
                  options={[
                    { value: 'image/png', label: 'PNG (Lossless)' },
                    { value: 'image/jpeg', label: 'JPEG (Compact)' },
                  ]}
                />
                <Select
                  label="Output Resolution"
                  value={photoResolution}
                  onChange={(v) => setPhotoResolution(v as PhotoResolutionPreset)}
                  options={[
                    { value: 'standard', label: 'Standard' },
                    { value: 'high', label: 'High Quality' },
                    { value: 'original', label: 'Original Template' },
                  ]}
                />
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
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

                <Button
                  variant="outline"
                  size="md"
                  disabled={!hasPhotos || isComposing || !composedUrl}
                  onClick={() => setPrintModalOpen(true)}
                  iconLeft={<Printer className="h-4 w-4" />}
                  className="w-full"
                >
                  Print-Ready Preview (4×6 / Original)
                </Button>
              </div>
            </Card>
          </div>
        )}

        {/* OPTION B: VIDEO (All Slots Video) */}
        {activeTab === 'video' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 flex flex-col items-center justify-center bg-white/75 min-h-[460px]">
              {!hasVideos ? (
                <p className="text-sm text-[#77768A]">
                  Video recording was not supported on this browser during capture.
                </p>
              ) : activeExportMatchesTab ? (
                <div className="flex flex-col items-center gap-4 w-full">
                  <Badge variant="mint">Composed Video Ready</Badge>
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
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => {
                        URL.revokeObjectURL(exportedVideo.url);
                        setExportedVideo(null);
                      }}
                    >
                      Back to Live Preview
                    </Button>
                  </div>
                </div>
              ) : (
                <HybridPreviewStage
                  template={selectedTemplate}
                  slots={allVideoSlots}
                  backgroundColor={customBgColor}
                  caption={customCaption}
                  eventName={selectedEvent?.name}
                  brandName={settings.brandName}
                  effectId={videoEffect}
                />
              )}
            </Card>

            <Card className="lg:col-span-5 flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-bold text-[#25243A]">
                  Full Video Composition
                </h2>
                <p className="text-xs text-[#77768A]">
                  All {selectedTemplate.slots.length} slots play their captured pre-shutter video clips simultaneously inside your template.
                </p>
              </div>

              {compatibleTemplates.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                    Switch Template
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
                            : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10'
                        }`}
                      >
                        {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {renderVideoEffectsAndMusicControls()}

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
                    disabled={!hasVideos}
                    onClick={() => handleExportVideo('video')}
                    iconLeft={<Video className="h-4 w-4" />}
                    className="w-full"
                  >
                    {activeExportMatchesTab
                      ? 'Re-Render Video Composition'
                      : 'Generate & Export Video'}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* OPTION C: HYBRID (Per-slot Photo / Video Mixer) */}
        {activeTab === 'hybrid' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            <Card className="lg:col-span-7 flex flex-col items-center justify-center bg-white/75 min-h-[460px]">
              {activeExportMatchesTab ? (
                <div className="flex flex-col items-center gap-4 w-full">
                  <Badge variant="mint">Hybrid Composition Ready</Badge>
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
                      Download Hybrid Video (.{getVideoExtension(exportedVideo.mimeType).toUpperCase()})
                    </Button>
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => {
                        URL.revokeObjectURL(exportedVideo.url);
                        setExportedVideo(null);
                      }}
                    >
                      Back to Hybrid Mixer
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
                  effectId={videoEffect}
                />
              )}
            </Card>

            <Card className="lg:col-span-5 flex flex-col gap-5">
              <div>
                <h2 className="text-lg font-bold text-[#25243A]">
                  Mix Photo &amp; Video Per Slot
                </h2>
                <p className="text-xs text-[#77768A]">
                  Independently assign Photo or Video to each slot without losing your original captures.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyHybridPreset('alternating')}
                  className="rounded-full bg-[#EDE9FE] px-3 py-1.5 text-xs font-semibold text-[#6D28D9] hover:bg-[#DDD6FE] cursor-pointer"
                >
                  Mix Photo + Video
                </button>
                <button
                  type="button"
                  onClick={() => applyHybridPreset('all-video')}
                  className="rounded-full bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 cursor-pointer"
                >
                  All Video
                </button>
                <button
                  type="button"
                  onClick={() => applyHybridPreset('all-photo')}
                  className="rounded-full bg-[#FAFAFC] px-3 py-1.5 text-xs font-semibold text-[#25243A] border border-[#25243A]/10 cursor-pointer"
                >
                  All Photo
                </button>
              </div>

              {compatibleTemplates.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
                    Switch Template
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
                            : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10'
                        }`}
                      >
                        {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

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

              {renderVideoEffectsAndMusicControls()}

              <div className="pt-2 space-y-3">
                {isExportingVideo ? (
                  <div className="rounded-2xl bg-[#EDE9FE]/50 p-4 text-center space-y-2.5 border border-[#8B5CF6]/20">
                    <div className="text-sm font-bold text-[#25243A]">
                      Rendering Hybrid Composition... {exportProgress}%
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
                    onClick={() => handleExportVideo('hybrid')}
                    iconLeft={<Layers className="h-4 w-4" />}
                    className="w-full"
                  >
                    {activeExportMatchesTab
                      ? 'Re-Render Hybrid Video'
                      : 'Export Hybrid Composition'}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* OPTION D: CREATE PHOTO SLIDESHOW */}
        {activeTab === 'slideshow' && (
          <SlideshowPanel
            slots={captureSlots}
            brandName={settings.brandName}
            defaultCaption={customCaption || selectedEvent?.name || ''}
          />
        )}

        {/* Optional Session Asset Download All (ZIP) */}
        <Card className="mt-6 flex flex-col gap-4 border border-[#8B5CF6]/15 bg-white/90">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#25243A]">
                  Session Assets &amp; Optional Download
                </h2>
                {autoVideoStatus === 'preparing' && (
                  <Badge variant="lavender">Preparing Video</Badge>
                )}
                {autoVideoStatus === 'rendering' && (
                  <Badge variant="lavender">Rendering Video · {exportProgress}%</Badge>
                )}
                {autoVideoStatus === 'finalizing' && (
                  <Badge variant="lavender">Finalizing Video</Badge>
                )}
                {autoVideoStatus === 'ready' && (
                  <Badge variant="mint">Video Ready</Badge>
                )}
                {autoVideoStatus === 'failed' && (
                  <Badge variant="coral">Rendering Failed</Badge>
                )}
              </div>
              <p className="text-xs text-[#77768A]">
                Download all photos, videos, and session assets in one ZIP file.
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              disabled={isZipping || isExportingVideo}
              onClick={handleDownloadAll}
              iconLeft={<Download className="h-4 w-4" />}
              className="shrink-0"
            >
              {isExportingVideo
                ? `Waiting for video... ${exportProgress}%`
                : isZipping
                ? `Creating ZIP... ${zipProgress}%`
                : 'Download All'}
            </Button>
          </div>

          {isExportingVideo && (
            <div className="space-y-1.5 rounded-2xl bg-[#EDE9FE]/50 p-3.5 border border-[#8B5CF6]/15">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#6D28D9]">
                <span>
                  {autoVideoStatus === 'preparing'
                    ? 'Preparing Video...'
                    : autoVideoStatus === 'finalizing'
                    ? 'Finalizing Video...'
                    : 'Rendering Video...'}
                </span>
                <span>{exportProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                <div
                  className="h-full bg-gradient-to-r from-[#FB7185] via-[#A78BFA] to-[#8B5CF6] transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            </div>
          )}

          {autoVideoStatus === 'failed' && !isExportingVideo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              <span>Rendering Failed{autoVideoError ? `: ${autoVideoError}` : ''}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExportVideo(hasVideos ? 'video' : 'hybrid')}
                iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retry Video Render
              </Button>
            </div>
          )}

          {autoVideoStatus === 'ready' && exportedVideo && (
            <div className="overflow-hidden rounded-2xl border border-[#25243A]/10 bg-black/95">
              <video
                src={exportedVideo.url}
                controls
                playsInline
                className="mx-auto max-h-64 w-full object-contain"
              />
            </div>
          )}

          {isZipping && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#77768A]">
                <span>{zipStage}</span>
                <span>{zipProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDE9FE]">
                <div
                  className="h-full bg-gradient-to-r from-[#FB7185] via-[#A78BFA] to-[#8B5CF6] transition-all duration-200"
                  style={{ width: `${zipProgress}%` }}
                />
              </div>
            </div>
          )}

          {zipError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
              {zipError}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1 border-t border-[#25243A]/8">
            <Button
              variant="outline"
              size="sm"
              disabled={isZipping || !hasPhotos}
              onClick={handleDownloadIndividualPhotos}
              iconLeft={<ImageIcon className="h-3.5 w-3.5" />}
            >
              Download Individual Photos ({capturedPhotos.length})
            </Button>
            {composedUrl && (
              <Button
                variant="outline"
                size="sm"
                disabled={isZipping}
                onClick={handleDownloadPhoto}
                iconLeft={<Download className="h-3.5 w-3.5" />}
              >
                Download Template Output
              </Button>
            )}
            {exportedVideo && (
              <Button
                variant="outline"
                size="sm"
                disabled={isZipping || isExportingVideo}
                onClick={handleDownloadExportedVideo}
                iconLeft={<Video className="h-3.5 w-3.5" />}
              >
                Download Video
              </Button>
            )}
          </div>
        </Card>
      </main>

      {/* Print-Ready Output Modal */}
      <Modal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        title="Print-Ready Photo Preparation"
        subtitle="Preview your photo formatted for printing, download a high-res PNG, or print directly."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setPrintSize('4x6')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                printSize === '4x6'
                  ? 'bg-[#25243A] text-white'
                  : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10'
              }`}
            >
              4 × 6 Inches (300 DPI)
            </button>
            <button
              type="button"
              onClick={() => setPrintSize('original')}
              className={`rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer ${
                printSize === 'original'
                  ? 'bg-[#25243A] text-white'
                  : 'bg-[#FAFAFC] text-[#77768A] border border-[#25243A]/10'
              }`}
            >
              Original Template Ratio
            </button>
          </div>

          <div className="flex min-h-[280px] items-center justify-center rounded-2xl bg-[#FAFAFC] p-4 border border-[#25243A]/10">
            {preparingPrint ? (
              <LoadingSpinner label="Preparing print sheet..." />
            ) : (
              printUrl && (
                <img
                  src={printUrl}
                  alt="Print preview"
                  className="max-h-[48vh] w-auto rounded-lg shadow-md border border-[#25243A]/10"
                />
              )
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="outline"
              className="flex-1"
              disabled={!printUrl || preparingPrint}
              onClick={() => {
                const a = document.createElement('a');
                a.href = printUrl;
                a.download = `photobooth-print-${printSize}-${Date.now()}.png`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                recordOutputExport('print');
                showToast('Print-ready file downloaded!', 'success');
              }}
              iconLeft={<Download className="h-4 w-4" />}
            >
              Download Print File
            </Button>
            <Button
              variant="primary"
              className="flex-1"
              disabled={!printUrl || preparingPrint}
              onClick={() => {
                recordOutputExport('print');
                triggerBrowserPrint(printUrl);
              }}
              iconLeft={<Printer className="h-4 w-4" />}
            >
              Print Now
            </Button>
          </div>
        </div>
      </Modal>
    </PastelBackdrop>
  );
};
