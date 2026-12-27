import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Laptop, Smartphone, Sparkles } from 'lucide-react';
import { PastelBackdrop } from '../components/ui/PastelBackdrop';
import { Navbar } from '../components/layout/Navbar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { HeroCollage } from '../components/home/HeroCollage';
import { useBooth } from '../context/BoothContext';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useBooth();
  const [launchMode, setLaunchMode] = useState<'direct' | 'remote'>('direct');

  const branding =
    settings.branding?.enabled && settings.branding?.applyToWelcome
      ? settings.branding
      : null;

  const handleStart = () => {
    if (launchMode === 'remote') {
      navigate('/remote');
    } else {
      navigate('/booth');
    }
  };

  return (
    <PastelBackdrop>
      <Navbar brandName={branding?.organizationName || settings.brandName} />

      <main className="mx-auto flex flex-1 w-full max-w-5xl flex-col items-center justify-center px-4 py-6 sm:py-8 text-center">
        {branding?.logoDataUrl && (
          <img
            src={branding.logoDataUrl}
            alt="Event logo"
            className="mb-3 h-12 w-auto object-contain"
          />
        )}

        <Badge variant="lavender" className="mb-4 uppercase tracking-wider text-[11px] px-4 py-1.5">
          <Sparkles className="h-3.5 w-3.5 text-[#8B5CF6]" />
          {branding?.eventName || 'Digital Photobooth Experience'}
        </Badge>

        <h1 className="flex flex-wrap items-center justify-center gap-2 text-3xl sm:text-5xl lg:text-[52px] font-extrabold tracking-tight text-[#25243A] leading-[1.12]">
          <span>{branding?.tagline || "Let's Make Some Memories!"}</span>
          <span aria-hidden="true" className="inline-flex text-amber-400">
            ✨
          </span>
        </h1>

        <p className="mt-3 max-w-xl text-sm sm:text-base text-[#77768A] leading-relaxed">
          {branding?.eventSubtitle ||
            'Your moments, your poses, your memories. Capture something special with just a few clicks.'}
        </p>

        <div className="my-2 sm:my-4 w-full">
          <HeroCollage />
        </div>

        {/* Compact Mode Selection (Direct Mode / Remote Mode) */}
        <div className="mb-4 grid w-full max-w-md grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setLaunchMode('direct')}
            className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer border ${
              launchMode === 'direct'
                ? 'bg-white border-[#8B5CF6] ring-2 ring-[#8B5CF6]/20 shadow-sm'
                : 'bg-white/70 border-[#25243A]/10 hover:bg-white'
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EDE9FE] text-[#8B5CF6]">
              <Laptop className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#25243A]">Direct Mode</span>
              <span className="block truncate text-[10px] text-[#77768A]">Control on laptop</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLaunchMode('remote')}
            className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left transition-all cursor-pointer border ${
              launchMode === 'remote'
                ? 'bg-white border-[#8B5CF6] ring-2 ring-[#8B5CF6]/20 shadow-sm'
                : 'bg-white/70 border-[#25243A]/10 hover:bg-white'
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFE4E6] text-[#FB7185]">
              <Smartphone className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[#25243A]">Remote Mode</span>
              <span className="block truncate text-[10px] text-[#77768A]">Phone remote control</span>
            </span>
          </button>
        </div>

        <div className="mt-1 flex flex-col items-center gap-3">
          <Button
            size="xl"
            variant="primary"
            onClick={handleStart}
            iconRight={<ArrowRight className="h-4 w-4" />}
            className="uppercase tracking-wider font-bold min-w-[240px]"
          >
            {launchMode === 'remote' ? 'Open Remote Mode' : 'Start Photobooth'}
          </Button>
          <p className="text-xs sm:text-sm text-[#77768A]">
            {launchMode === 'remote'
              ? 'Pair your smartphone to control the laptop photobooth remotely.'
              : 'Ready when you are. Just smile and strike a pose!'}
          </p>
        </div>
      </main>
    </PastelBackdrop>
  );
};
