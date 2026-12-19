import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  padding = 'md',
  onClick,
}) => {
  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-6',
    lg: 'p-8',
  };

  return (
    <div
      onClick={onClick}
      className={`rounded-3xl bg-white/90 backdrop-blur-md border border-[#25243A]/8 shadow-[0_12px_36px_-12px_rgba(37,36,58,0.08)] ${paddings[padding]} ${className}`}
    >
      {children}
    </div>
  );
};
