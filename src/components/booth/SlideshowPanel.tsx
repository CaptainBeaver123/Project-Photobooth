import React, { useRef, useState } from 'react';
import { Check, Download, Film, Music, QrCode, Sparkles, X } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Select } from '../ui/Select';
import { useToast } from '../ui/Toast';
import {
  generateSlideshowVideo,
  type SlideshowAspect,
  type SlideshowStyle,
  type SlideshowTransition,
} from '../../utils/slideshowGenerator';
import { getVideoExtension } from '../../utils/videoRecorder';
import type { CaptureSlotMedia } from '../../types/photobooth';

interface SlideshowPanelProps {
  slots: CaptureSlotMedia[];
  brandName: string;
  defaultCaption?: string;
  onShareVideo?: (blob: Blob, mimeType: string) => void;
}

const STYLES: SlideshowStyle[] = [
  'Clean & Minimal',
  'Colorful Memories',
  'Film / Vintage',
  'Modern Event Recap',
];

export const SlideshowPanel: React.FC<SlideshowPanelProps> = ({
  slots,
  brandName,
  defaultCaption = '',
  onShareVideo,
}) => {
  const { showToast } = useToast();
  const availablePhotos = slots.filter((s) => Boolean(s.photo));

  const [orderedPhotos, setOrderedPhotos] = useState(() =>
    availablePhotos.map((s) => s.photo!)
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    availablePhotos.map((s) => s.photo!.id)
  );
  const [durationPerPhoto, setDurationPerPhoto] = useState<2 | 3 | 5>(3);
  const [transition, setTransition] = useState<SlideshowTransition>('fade');
  const [aspectRatio, setAspectRatio] = useState<SlideshowAspect>('9:16');
  const [style, setStyle] = useState<SlideshowStyle>('Colorful Memories');
  const [includeIntroOutro, setIncludeIntroOutro] = useState(true);
  const [caption, setCaption] = useState(defaultCaption);
  const [audioFile, setAudioFile] = useState<File | null>(null);

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    mimeType: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const togglePhoto = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const movePhoto = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= orderedPhotos.length) return;
    setOrderedPhotos((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleGenerate = async () => {
    const chosenUrls = orderedPhotos
      .filter((p) => selectedIds.includes(p.id))
      .map((p) => p.url);

    if (chosenUrls.length === 0) {
      showToast('Please select at least one photo.', 'error');
      return;
    }

    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);
    setGenerating(true);
    setProgress(0);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const out = await generateSlideshowVideo({
        photoUrls: chosenUrls,
        durationPerPhoto,
        transition,
        aspectRatio,
        style,
        includeIntroOutro,
        caption,
        brandName,
        audioFile,
        onProgress: setProgress,
        signal: controller.signal,
      });
      setResult({ blob: out.blob, url: out.url, mimeType: out.mimeType });
      showToast('Slideshow video generated!', 'success');
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') {
        showToast('Could not generate slideshow video.', 'error');
      }
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const ext = getVideoExtension(result.mimeType);
    const a = document.createElement('a');
    a.href = result.url;
    a.download = `photobooth-slideshow-${Date.now()}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (availablePhotos.length === 0) {
    return (
      <Card className="text-center py-12">
        <p className="text-sm text-[#77768A]">
          No still photographs were captured in this session.
        </p>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Slideshow Preview */}
      <Card className="lg:col-span-7 flex flex-col items-center justify-center min-h-[420px] bg-white/75">
        {generating ? (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#A78BFA]/30 border-t-[#8B5CF6]" />
            <div>
              <div className="text-base font-bold text-[#25243A]">
                Rendering Slideshow Video... {progress}%
              </div>
              <p className="text-xs text-[#77768A] mt-1">
                Combining photos, transitions, and branding
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => abortRef.current?.abort()}
              iconLeft={<X className="h-3.5 w-3.5" />}
            >
              Cancel
            </Button>
          </div>
        ) : result ? (
          <div className="flex flex-col items-center gap-4 w-full">
            <video
              src={result.url}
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
                onClick={handleDownload}
                iconLeft={<Download className="h-4 w-4" />}
              >
                Download Slideshow (.{getVideoExtension(result.mimeType).toUpperCase()})
              </Button>
              {onShareVideo && (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => onShareVideo(result.blob, result.mimeType)}
                  iconLeft={<QrCode className="h-4 w-4" />}
                >
                  Share via QR
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center max-w-sm py-10">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDE9FE] text-[#8B5CF6]">
              <Film className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-[#25243A]">
              Create Photo Slideshow
            </h3>
            <p className="mt-1.5 text-xs text-[#77768A]">
              Select and reorder your photos, choose a style and transition, then click{' '}
              <strong>Generate Slideshow Video</strong>.
            </p>
          </div>
        )}
      </Card>

      {/* Slideshow Controls */}
      <Card className="lg:col-span-5 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-2">
            Select &amp; Reorder Photos ({selectedIds.length}/{orderedPhotos.length})
          </label>
          <div className="grid grid-cols-4 gap-2">
            {orderedPhotos.map((photo, idx) => {
              const selected = selectedIds.includes(photo.id);
              return (
                <div key={photo.id} className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => togglePhoto(photo.id)}
                    className={`relative aspect-square overflow-hidden rounded-xl border-2 transition-all cursor-pointer ${
                      selected
                        ? 'border-[#8B5CF6] ring-2 ring-[#8B5CF6]/25'
                        : 'border-transparent opacity-45'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={`Slide ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    {selected && (
                      <span className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#8B5CF6] text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                  <div className="flex justify-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePhoto(idx, -1)}
                      className="rounded bg-[#FAFAFC] px-1.5 py-0.5 text-[10px] font-bold text-[#25243A] border border-[#25243A]/10 disabled:opacity-30 cursor-pointer"
                      title="Move left"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedPhotos.length - 1}
                      onClick={() => movePhoto(idx, 1)}
                      className="rounded bg-[#FAFAFC] px-1.5 py-0.5 text-[10px] font-bold text-[#25243A] border border-[#25243A]/10 disabled:opacity-30 cursor-pointer"
                      title="Move right"
                    >
                      →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <Select
          label="Visual Style"
          value={style}
          onChange={(v) => setStyle(v as SlideshowStyle)}
          options={STYLES.map((s) => ({ value: s, label: s }))}
        />

        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Duration / Photo"
            value={String(durationPerPhoto)}
            onChange={(v) => setDurationPerPhoto(Number(v) as 2 | 3 | 5)}
            options={[
              { value: '2', label: '2 Seconds' },
              { value: '3', label: '3 Seconds' },
              { value: '5', label: '5 Seconds' },
            ]}
          />
          <Select
            label="Transition"
            value={transition}
            onChange={(v) => setTransition(v as SlideshowTransition)}
            options={[
              { value: 'fade', label: 'Fade' },
              { value: 'slide', label: 'Slide' },
              { value: 'none', label: 'None' },
            ]}
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['9:16', '16:9', '1:1'] as const).map((ar) => (
            <button
              key={ar}
              type="button"
              onClick={() => setAspectRatio(ar)}
              className={`rounded-xl py-2 text-xs font-bold border transition-colors cursor-pointer ${
                aspectRatio === ar
                  ? 'bg-[#25243A] text-white border-[#25243A]'
                  : 'bg-[#FAFAFC] text-[#77768A] border-[#25243A]/10'
              }`}
            >
              {ar}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#77768A] mb-1">
            Caption (Optional)
          </label>
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Event Highlights"
            className="w-full rounded-2xl border border-[#25243A]/12 bg-white px-4 py-2 text-sm focus:border-[#8B5CF6] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-3.5 py-2.5 border border-[#25243A]/8">
          <span className="text-xs font-semibold text-[#25243A]">
            Include Intro &amp; Outro Cards
          </span>
          <input
            type="checkbox"
            checked={includeIntroOutro}
            onChange={(e) => setIncludeIntroOutro(e.target.checked)}
            className="h-4 w-4 accent-[#8B5CF6]"
          />
        </div>

        <label className="flex items-center justify-between rounded-2xl border border-dashed border-[#25243A]/15 bg-[#FAFAFC] px-4 py-2.5 text-xs font-semibold text-[#25243A] cursor-pointer hover:border-[#8B5CF6]/50">
          <span className="inline-flex items-center gap-2 truncate">
            <Music className="h-4 w-4 text-[#FB7185] shrink-0" />
            {audioFile ? audioFile.name : 'Upload Background Music (Optional)'}
          </span>
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
            className="hidden"
          />
        </label>

        <Button
          variant="primary"
          size="lg"
          disabled={generating || selectedIds.length === 0}
          onClick={handleGenerate}
          iconLeft={<Sparkles className="h-4 w-4" />}
          className="w-full"
        >
          {result ? 'Regenerate Slideshow' : 'Generate Slideshow Video'}
        </Button>
      </Card>
    </div>
  );
};
