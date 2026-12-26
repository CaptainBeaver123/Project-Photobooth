import React from 'react';

interface BrandLogoProps {
  brandName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  brandName = 'Photobooth by Encang',
  size = 'md',
}) => {
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  };

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-xl',
  };

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        className={iconSizes[size]}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Soft shadow */}
        <rect x="6" y="13" width="36" height="27" rx="7" fill="#E9D5FF" />
        {/* Top shutter / viewfinder bump */}
        <path
          d="M17 11C17 9.34315 18.3431 8 20 8H28C29.6569 8 31 9.34315 31 11V13H17V11Z"
          fill="#60A5FA"
          stroke="#25243A"
          strokeWidth="2"
        />
        <rect
          x="10"
          y="9.5"
          width="5"
          height="3"
          rx="1.5"
          fill="#FDE68A"
          stroke="#25243A"
          strokeWidth="1.6"
        />
        {/* Camera body */}
        <rect
          x="6"
          y="12"
          width="36"
          height="26"
          rx="6.5"
          fill="#FB7185"
          stroke="#25243A"
          strokeWidth="2"
        />
        {/* Pastel lavender stripe */}
        <rect x="7" y="19" width="34" height="12" fill="#A78BFA" opacity="0.55" />
        {/* Flash */}
        <circle
          cx="35"
          cy="17.5"
          r="2.2"
          fill="#FDE68A"
          stroke="#25243A"
          strokeWidth="1.5"
        />
        {/* Outer lens */}
        <circle
          cx="24"
          cy="25"
          r="8.5"
          fill="#FFFFFF"
          stroke="#25243A"
          strokeWidth="2"
        />
        {/* Inner lens */}
        <circle
          cx="24"
          cy="25"
          r="5.5"
          fill="#60A5FA"
          stroke="#25243A"
          strokeWidth="1.8"
        />
        <circle cx="24" cy="25" r="2.6" fill="#25243A" />
        <circle cx="26" cy="23" r="1.3" fill="#FFFFFF" />
      </svg>
      <span
        className={`font-bold tracking-tight text-[#25243A] ${textSizes[size]}`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {brandName}
      </span>
    </div>
  );
};
