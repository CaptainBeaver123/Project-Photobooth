import React from 'react';

interface PastelBackdropProps {
  children: React.ReactNode;
  className?: string;
}

export const PastelBackdrop: React.FC<PastelBackdropProps> = ({
  children,
  className = '',
}) => {
  return (
    <div className={`relative min-h-screen w-full overflow-hidden bg-[#FAFAFC] ${className}`}>
      {/* Soft pastel mesh aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        {/* Top-left lavender wash */}
        <div className="absolute -top-32 -left-32 h-[520px] w-[520px] rounded-full bg-[#A78BFA]/18 blur-[110px]" />
        {/* Bottom-left coral pink wash */}
        <div className="absolute -bottom-36 -left-24 h-[460px] w-[460px] rounded-full bg-[#FB7185]/16 blur-[110px]" />
        {/* Top-right coral/lavender wash */}
        <div className="absolute -top-24 right-0 h-[440px] w-[440px] rounded-full bg-[#FB7185]/12 blur-[110px]" />
        {/* Middle-right sky blue wash */}
        <div className="absolute top-1/3 -right-24 h-[460px] w-[460px] rounded-full bg-[#60A5FA]/16 blur-[110px]" />
        {/* Bottom-right soft yellow wash */}
        <div className="absolute -bottom-32 right-16 h-[420px] w-[420px] rounded-full bg-[#FDE68A]/25 blur-[110px]" />

        {/* Subtle decorative sparkles & squiggles */}
        <svg
          className="absolute top-28 left-[14%] h-7 w-7 text-[#A78BFA]/45"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5L12 1Z" />
        </svg>
        <svg
          className="absolute bottom-24 right-[12%] h-6 w-6 text-[#FDE68A]"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path d="M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5L12 1Z" />
        </svg>
        <svg
          className="hidden md:block absolute top-[46%] right-[8%] h-8 w-12 text-[#FB7185]/35"
          viewBox="0 0 48 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        >
          <path d="M3 16C8 6 14 6 19 14C24 22 30 20 35 10C38 4 42 5 45 11" />
        </svg>
        <svg
          className="hidden md:block absolute bottom-[18%] left-[14%] h-8 w-12 text-[#A78BFA]/35"
          viewBox="0 0 48 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        >
          <path d="M3 10C9 4 14 18 21 14C27 10 31 4 38 14C41 18 44 15 46 11" />
        </svg>
        <span className="absolute top-[52%] left-[11%] h-2.5 w-2.5 rounded-full bg-[#FB7185]/35" />
        <span className="absolute bottom-[14%] left-[12%] h-2.5 w-2.5 rounded-full bg-[#60A5FA]/40" />
        <span className="absolute top-[22%] right-[16%] h-2 w-2 rounded-full bg-[#A78BFA]/40" />
      </div>

      <div className="relative z-10 flex min-h-screen flex-col">{children}</div>
    </div>
  );
};
