import React from 'react';

const MiniStripCard: React.FC<{
  bg: string;
  frameColors: [string, string, string];
  sprockets?: boolean;
  className?: string;
}> = ({ bg, frameColors, sprockets = false, className = '' }) => (
  <div
    className={`relative rounded-xl border-2 border-[#25243A]/85 p-2 shadow-[0_12px_28px_-8px_rgba(37,36,58,0.18)] ${className}`}
    style={{ backgroundColor: bg }}
  >
    <div className="flex items-stretch gap-1.5">
      {sprockets && (
        <div className="flex flex-col justify-between py-1">
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="h-2 w-1.5 rounded-[2px] border border-[#25243A]/40 bg-[#FAFAFC]"
            />
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {frameColors.map((c, idx) => (
          <div
            key={idx}
            className="h-11 w-14 sm:h-12 sm:w-16 rounded-md border border-[#25243A]/20 overflow-hidden flex items-center justify-center relative"
            style={{ backgroundColor: c }}
          >
            {/* Playful abstract portrait silhouettes */}
            <div className="flex items-end gap-1 translate-y-1">
              <div className="flex flex-col items-center">
                <span className="h-3.5 w-3.5 rounded-full bg-[#25243A]/75" />
                <span className="mt-0.5 h-3.5 w-5 rounded-t-full bg-[#25243A]/60" />
              </div>
              <div className="flex flex-col items-center">
                <span className="h-3 w-3 rounded-full bg-[#FB7185]/85" />
                <span className="mt-0.5 h-3 w-4.5 rounded-t-full bg-[#8B5CF6]/70" />
              </div>
            </div>
          </div>
        ))}
      </div>
      {sprockets && (
        <div className="flex flex-col justify-between py-1">
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="h-2 w-1.5 rounded-[2px] border border-[#25243A]/40 bg-[#FAFAFC]"
            />
          ))}
        </div>
      )}
    </div>
  </div>
);

const MiniPolaroid: React.FC<{
  bg: string;
  innerBg: string;
  clip?: 'paperclip' | 'tape';
  className?: string;
}> = ({ bg, innerBg, clip = 'tape', className = '' }) => (
  <div
    className={`relative rounded-lg border-2 border-[#25243A]/85 p-2 pb-4 shadow-[0_14px_28px_-8px_rgba(37,36,58,0.2)] ${className}`}
    style={{ backgroundColor: bg }}
  >
    {clip === 'tape' && (
      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 h-4 w-9 rotate-[-3deg] rounded-[2px] bg-[#FDE68A]/90 border border-[#25243A]/20" />
    )}
    {clip === 'paperclip' && (
      <div className="absolute -top-3 left-1/2 -translate-x-1/2 h-5 w-2.5 rounded-full border-2 border-[#25243A]/75" />
    )}
    <div
      className="h-16 w-16 sm:h-20 sm:w-20 rounded-sm border border-[#25243A]/20 flex items-end justify-center overflow-hidden"
      style={{ backgroundColor: innerBg }}
    >
      <div className="flex items-end gap-1.5 translate-y-1">
        <div className="flex flex-col items-center">
          <span className="h-4.5 w-4.5 rounded-full bg-[#25243A]/80" />
          <span className="mt-0.5 h-5 w-7 rounded-t-full bg-[#60A5FA]/80" />
        </div>
        <div className="flex flex-col items-center">
          <span className="h-4 w-4 rounded-full bg-[#25243A]/75" />
          <span className="mt-0.5 h-4.5 w-6 rounded-t-full bg-[#FB7185]/80" />
        </div>
      </div>
    </div>
  </div>
);

export const HeroCollage: React.FC = () => {
  return (
    <div className="relative mx-auto flex w-full max-w-[660px] items-center justify-center py-4 sm:py-6 select-none">
      {/* Decorative smiley sticker */}
      <div className="hidden sm:flex absolute left-[24%] top-2 z-20 h-9 w-9 -rotate-12 items-center justify-center rounded-full border-2 border-[#25243A] bg-[#FDE68A] shadow-sm">
        <span className="text-sm font-bold text-[#25243A]">☺</span>
      </div>

      {/* Film canister left */}
      <svg
        className="hidden sm:block absolute left-6 bottom-6 z-20 h-14 w-14 -rotate-12 animate-float-slow"
        viewBox="0 0 64 64"
        fill="none"
      >
        <rect x="16" y="14" width="24" height="36" rx="4" fill="#FDE68A" stroke="#25243A" strokeWidth="2.5" />
        <rect x="14" y="10" width="28" height="6" rx="2" fill="#60A5FA" stroke="#25243A" strokeWidth="2.5" />
        <rect x="20" y="22" width="16" height="18" rx="2" fill="#FB7185" opacity="0.7" />
        <path d="M40 28H52V42H40" fill="#A78BFA" stroke="#25243A" strokeWidth="2.5" strokeLinejoin="round" />
      </svg>

      {/* Main overlapping strips & polaroids */}
      <div className="relative flex items-center justify-center">
        {/* Left white filmstrip */}
        <MiniStripCard
          bg="#FFFFFF"
          frameColors={['#FDE68A', '#BAE6FD', '#FBCFE8']}
          sprockets
          className="-rotate-9 -mr-4 z-10"
        />

        {/* Yellow polaroid overlapping */}
        <MiniPolaroid
          bg="#FEF08A"
          innerBg="#E0F2FE"
          clip="paperclip"
          className="-rotate-6 -ml-8 -mr-6 translate-y-4 z-20"
        />

        {/* Center pastel pink strip */}
        <MiniStripCard
          bg="#FCE7F3"
          frameColors={['#DDD6FE', '#FEF08A', '#BFDBFE']}
          className="-rotate-2 -translate-y-2 z-15"
        />

        {/* Right lavender filmstrip */}
        <MiniStripCard
          bg="#EDE9FE"
          frameColors={['#FECDD3', '#A7F3D0', '#FDE68A']}
          sprockets
          className="rotate-7 -ml-3 z-10"
        />

        {/* Sky blue polaroid overlapping right */}
        <MiniPolaroid
          bg="#DBEAFE"
          innerBg="#FCE7F3"
          clip="tape"
          className="rotate-6 -ml-10 translate-y-5 z-20"
        />

        {/* Cute illustrated cameras on the right */}
        <div className="hidden sm:flex flex-col gap-3 -ml-4 z-25">
          {/* Pink & Sky camera */}
          <svg className="h-20 w-24 rotate-6 drop-shadow-md" viewBox="0 0 96 80" fill="none">
            <path d="M32 18C32 14.6863 34.6863 12 38 12H58C61.3137 12 64 14.6863 64 18V22H32V18Z" fill="#60A5FA" stroke="#25243A" strokeWidth="2.5" />
            <rect x="12" y="22" width="72" height="48" rx="12" fill="#FB7185" stroke="#25243A" strokeWidth="2.5" />
            <rect x="14" y="34" width="68" height="22" fill="#FBCFE8" opacity="0.6" />
            <circle cx="71" cy="30" r="4" fill="#FDE68A" stroke="#25243A" strokeWidth="2" />
            <circle cx="48" cy="46" r="16" fill="#FFFFFF" stroke="#25243A" strokeWidth="2.5" />
            <circle cx="48" cy="46" r="10.5" fill="#A78BFA" stroke="#25243A" strokeWidth="2.2" />
            <circle cx="48" cy="46" r="5" fill="#25243A" />
            <circle cx="51" cy="43" r="2.2" fill="#FFFFFF" />
          </svg>

          {/* Lavender & Yellow camera */}
          <svg className="h-20 w-24 -rotate-6 -translate-y-2 drop-shadow-md" viewBox="0 0 96 80" fill="none">
            <path d="M32 18C32 14.6863 34.6863 12 38 12H58C61.3137 12 64 14.6863 64 18V22H32V18Z" fill="#FDE68A" stroke="#25243A" strokeWidth="2.5" />
            <rect x="12" y="22" width="72" height="48" rx="12" fill="#A78BFA" stroke="#25243A" strokeWidth="2.5" />
            <rect x="14" y="34" width="68" height="22" fill="#EDE9FE" opacity="0.65" />
            <circle cx="71" cy="30" r="4" fill="#6EE7B7" stroke="#25243A" strokeWidth="2" />
            <circle cx="48" cy="46" r="16" fill="#FFFFFF" stroke="#25243A" strokeWidth="2.5" />
            <circle cx="48" cy="46" r="10.5" fill="#FB7185" stroke="#25243A" strokeWidth="2.2" />
            <circle cx="48" cy="46" r="5" fill="#25243A" />
            <circle cx="51" cy="43" r="2.2" fill="#FFFFFF" />
          </svg>
        </div>
      </div>

      {/* Tiny sparkles & confetti */}
      <span className="absolute top-6 right-[20%] text-[#FB7185] text-sm">♥</span>
      <span className="absolute bottom-4 left-[36%] h-2.5 w-2.5 rounded-full bg-[#6EE7B7]" />
      <span className="absolute top-12 left-[14%] text-[#FBBF24] text-base">✦</span>
      <span className="absolute bottom-8 right-[28%] text-[#8B5CF6] text-base">✦</span>
    </div>
  );
};
