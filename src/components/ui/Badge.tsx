import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'lavender' | 'coral' | 'sky' | 'mint' | 'yellow' | 'neutral';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'lavender',
  className = '',
}) => {
  const styles = {
    lavender: 'bg-[#EDE9FE] text-[#6D28D9]',
    coral: 'bg-rose-100 text-rose-700',
    sky: 'bg-sky-100 text-sky-700',
    mint: 'bg-emerald-100 text-emerald-700',
    yellow: 'bg-amber-100 text-amber-800',
    neutral: 'bg-[#25243A]/8 text-[#25243A]',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold tracking-wide ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
};
